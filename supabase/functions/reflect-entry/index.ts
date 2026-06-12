const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const promptVersion = 'v1'
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type ReflectRequest = {
  entryId?: string
}

type AuthUser = {
  id: string
}

type EntryRecord = {
  id: string
  user_id: string
  title: string
  body_markdown: string
  body_text: string | null
  mood: string
  tags: string[]
  entry_date: string
  updated_at: string
}

type ReflectionJson = {
  mirror: string
  feelings: string[]
  patterns: string[]
  question: string
  tiny_step: string
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  })
}

function requiredEnv(name: string) {
  const value = Deno.env.get(name)

  if (!value) {
    throw new Error(`${name} is not configured`)
  }

  return value
}

async function getAuthenticatedUser(req: Request) {
  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const anonKey = requiredEnv('SUPABASE_ANON_KEY')
  const authorization = req.headers.get('Authorization')

  if (!authorization) {
    return null
  }

  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      Authorization: authorization,
      apikey: anonKey,
    },
  })

  if (!response.ok) {
    return null
  }

  return (await response.json()) as AuthUser
}

async function fetchOwnEntry(entryId: string, authorization: string) {
  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const anonKey = requiredEnv('SUPABASE_ANON_KEY')
  const params = new URLSearchParams({
    id: `eq.${entryId}`,
    select:
      'id,user_id,title,body_markdown,body_text,mood,tags,entry_date,updated_at',
  })
  const response = await fetch(`${supabaseUrl}/rest/v1/entries?${params}`, {
    headers: {
      Authorization: authorization,
      apikey: anonKey,
    },
  })

  if (!response.ok) {
    throw new Error(`Entry request failed with ${response.status}`)
  }

  const rows = (await response.json()) as EntryRecord[]
  return rows[0] ?? null
}

const requiredReflectionFields = [
  'mirror',
  'feelings',
  'patterns',
  'question',
  'tiny_step',
]

function reflectionProperties() {
  return {
    mirror: {
      type: 'string',
      description: 'One gentle paragraph reflecting the core thought.',
    },
    feelings: {
      type: 'array',
      description: 'Two to four possible feelings, not diagnoses.',
      items: { type: 'string' },
    },
    patterns: {
      type: 'array',
      description: 'One to three recurring themes or tensions.',
      items: { type: 'string' },
    },
    question: {
      type: 'string',
      description: 'One open follow-up question.',
    },
    tiny_step: {
      type: 'string',
      description: 'One small optional next step.',
    },
  }
}

function geminiReflectionSchema() {
  return {
    type: 'object',
    propertyOrdering: requiredReflectionFields,
    properties: reflectionProperties(),
    required: requiredReflectionFields,
  }
}

function openAiReflectionSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: reflectionProperties(),
    required: requiredReflectionFields,
  }
}

function parseGeminiText(payload: Record<string, unknown>) {
  const candidates = payload.candidates

  if (!Array.isArray(candidates)) {
    return ''
  }

  const [firstCandidate] = candidates

  if (!firstCandidate || typeof firstCandidate !== 'object') {
    return ''
  }

  const content = (firstCandidate as { content?: unknown }).content

  if (!content || typeof content !== 'object') {
    return ''
  }

  const parts = (content as { parts?: unknown }).parts

  if (!Array.isArray(parts)) {
    return ''
  }

  return parts
    .map((part) => {
      if (!part || typeof part !== 'object') {
        return ''
      }

      const text = (part as { text?: unknown }).text
      return typeof text === 'string' ? text : ''
    })
    .join('')
}

function parseJsonText(text: string) {
  const trimmed = text.trim()
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)

  return JSON.parse(fencedMatch?.[1] ?? trimmed)
}

function stringifyError(value: unknown) {
  if (typeof value === 'string') {
    return value
  }

  if (value && typeof value === 'object') {
    const record = value as {
      error?: { message?: unknown; status?: unknown; code?: unknown }
      message?: unknown
    }

    if (typeof record.error?.message === 'string') {
      return record.error.status
        ? `${record.error.status}: ${record.error.message}`
        : record.error.message
    }

    if (typeof record.message === 'string') {
      return record.message
    }

    return JSON.stringify(value)
  }

  return 'Unknown error'
}

function normalizeReflection(value: unknown): ReflectionJson {
  if (!value || typeof value !== 'object') {
    throw new Error('Reflection response was not an object')
  }

  const record = value as Partial<ReflectionJson>
  const feelings = Array.isArray(record.feelings)
    ? record.feelings.filter((item): item is string => typeof item === 'string')
    : []
  const patterns = Array.isArray(record.patterns)
    ? record.patterns.filter((item): item is string => typeof item === 'string')
    : []

  if (
    typeof record.mirror !== 'string' ||
    typeof record.question !== 'string' ||
    typeof record.tiny_step !== 'string'
  ) {
    throw new Error('Reflection response missed required fields')
  }

  return {
    mirror: record.mirror.trim(),
    feelings: feelings.map((item) => item.trim()).filter(Boolean).slice(0, 4),
    patterns: patterns.map((item) => item.trim()).filter(Boolean).slice(0, 3),
    question: record.question.trim(),
    tiny_step: record.tiny_step.trim(),
  }
}

function getEntryText(entry: EntryRecord) {
  return (entry.body_text || entry.body_markdown).trim()
}

function reflectionSystemPrompt() {
  return [
    'You are Reflect, a gentle journal reflection companion.',
    'Mirror the writer without diagnosing, judging, prescribing, or overreaching.',
    'Preserve user voice. Keep output concise, warm, and practical.',
    'Never claim certainty about emotions. Use "may" or "might" when interpreting.',
  ].join(' ')
}

function buildEntryPrompt(entry: EntryRecord) {
  const entryText = getEntryText(entry)

  return [
    `Title: ${entry.title || 'Untitled reflection'}`,
    `Date: ${entry.entry_date}`,
    `Mood: ${entry.mood}`,
    `Tags: ${(entry.tags ?? []).join(', ') || 'none'}`,
    '',
    'Journal entry:',
    entryText.slice(0, 6000),
  ].join('\n')
}

function jsonOnlyInstruction() {
  return [
    'Return only valid JSON with this exact shape:',
    '{"mirror":"string","feelings":["string"],"patterns":["string"],"question":"string","tiny_step":"string"}',
    'Do not include markdown fences, commentary, or extra keys.',
  ].join(' ')
}

async function reflectWithGemini(entry: EntryRecord) {
  const apiKey = Deno.env.get('GEMINI_API_KEY')

  if (!apiKey) {
    return { error: 'GEMINI_API_KEY is not configured', status: 503 } as const
  }

  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash'
  const entryText = getEntryText(entry)

  if (!entryText) {
    return { error: 'Entry body is required', status: 400 } as const
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [
            {
              text: reflectionSystemPrompt(),
            },
          ],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: buildEntryPrompt(entry) }],
          },
        ],
        generationConfig: {
          temperature: 0.45,
          maxOutputTokens: 900,
          responseMimeType: 'application/json',
          responseSchema: geminiReflectionSchema(),
        },
      }),
    },
  )

  const payload = (await response.json()) as Record<string, unknown>

  if (!response.ok) {
    return {
      error: `Gemini request failed (${response.status}): ${stringifyError(payload)}`,
      status: response.status,
    } as const
  }

  const outputText = parseGeminiText(payload)

  if (!outputText) {
    return { error: 'Gemini response was empty', status: 502 } as const
  }

  try {
    return {
      model: `gemini/${model}`,
      reflection: normalizeReflection(parseJsonText(outputText)),
    } as const
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Gemini response parse failed',
      status: 502,
    } as const
  }
}

function parseOpenAiText(payload: Record<string, unknown>) {
  const choices = payload.choices

  if (!Array.isArray(choices)) {
    return ''
  }

  const [firstChoice] = choices

  if (!firstChoice || typeof firstChoice !== 'object') {
    return ''
  }

  const message = (firstChoice as { message?: unknown }).message

  if (!message || typeof message !== 'object') {
    return ''
  }

  const content = (message as { content?: unknown }).content
  return typeof content === 'string' ? content : ''
}

async function reflectWithNvidia(entry: EntryRecord) {
  const apiKey = Deno.env.get('NVIDIA_API_KEY')

  if (!apiKey) {
    return { error: 'NVIDIA_API_KEY is not configured', status: 503 } as const
  }

  const model = Deno.env.get('NVIDIA_MODEL') ?? 'minimaxai/minimax-m3'
  const entryText = getEntryText(entry)

  if (!entryText) {
    return { error: 'Entry body is required', status: 400 } as const
  }

  const response = await fetch(
    'https://integrate.api.nvidia.com/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'system',
            content: `${reflectionSystemPrompt()} ${jsonOnlyInstruction()}`,
          },
          {
            role: 'user',
            content: buildEntryPrompt(entry),
          },
        ],
        max_tokens: 900,
        temperature: 0.45,
        top_p: 0.95,
        stream: false,
      }),
    },
  )

  const payload = (await response.json()) as Record<string, unknown>

  if (!response.ok) {
    return {
      error: `NVIDIA request failed (${response.status}): ${stringifyError(payload)}`,
      status: response.status,
    } as const
  }

  const outputText = parseOpenAiText(payload)

  if (!outputText) {
    return { error: 'NVIDIA response was empty', status: 502 } as const
  }

  try {
    return {
      model: `nvidia/${model}`,
      reflection: normalizeReflection(parseJsonText(outputText)),
    } as const
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'NVIDIA response parse failed',
      status: 502,
    } as const
  }
}

async function reflectWithOpenAI(entry: EntryRecord) {
  const apiKey = Deno.env.get('OPENAI_API_KEY')

  if (!apiKey) {
    return { error: 'OPENAI_API_KEY is not configured', status: 503 } as const
  }

  const model = Deno.env.get('OPENAI_MODEL') ?? 'gpt-4o-mini'
  const entryText = getEntryText(entry)

  if (!entryText) {
    return { error: 'Entry body is required', status: 400 } as const
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content: reflectionSystemPrompt(),
        },
        {
          role: 'user',
          content: buildEntryPrompt(entry),
        },
      ],
      temperature: 0.45,
      max_tokens: 900,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'entry_reflection',
          strict: true,
          schema: openAiReflectionSchema(),
        },
      },
    }),
  })

  const payload = (await response.json()) as Record<string, unknown>

  if (!response.ok) {
    return {
      error: `OpenAI request failed (${response.status}): ${stringifyError(payload)}`,
      status: response.status,
    } as const
  }

  const outputText = parseOpenAiText(payload)

  if (!outputText) {
    return { error: 'OpenAI response was empty', status: 502 } as const
  }

  try {
    return {
      model: `openai/${model}`,
      reflection: normalizeReflection(parseJsonText(outputText)),
    } as const
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'OpenAI response parse failed',
      status: 502,
    } as const
  }
}

async function reflectWithConfiguredProvider(entry: EntryRecord) {
  const configuredProvider = Deno.env.get('AI_REFLECTION_PROVIDER')?.toLowerCase()
  const provider =
    configuredProvider === 'gemini' ||
    configuredProvider === 'openai' ||
    configuredProvider === 'nvidia'
      ? configuredProvider
      : Deno.env.get('NVIDIA_API_KEY')
        ? 'nvidia'
      : Deno.env.get('OPENAI_API_KEY')
        ? 'openai'
        : 'gemini'

  if (provider === 'nvidia') {
    return reflectWithNvidia(entry)
  }

  return provider === 'openai' ? reflectWithOpenAI(entry) : reflectWithGemini(entry)
}

async function upsertReflection(
  userId: string,
  entry: EntryRecord,
  reflection: ReflectionJson,
  model: string,
  authorization: string,
) {
  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const anonKey = requiredEnv('SUPABASE_ANON_KEY')
  const response = await fetch(
    `${supabaseUrl}/rest/v1/entry_reflections?on_conflict=user_id,entry_id`,
    {
      method: 'POST',
      headers: {
        Authorization: authorization,
        apikey: anonKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        entry_id: entry.id,
        user_id: userId,
        reflection_json: reflection,
        entry_updated_at_snapshot: entry.updated_at,
        model,
        prompt_version: promptVersion,
      }),
    },
  )

  if (!response.ok) {
    throw new Error(`Reflection save failed with ${response.status}`)
  }

  const rows = (await response.json()) as unknown[]
  return rows[0]
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }

  try {
    const authorization = req.headers.get('Authorization')
    const user = await getAuthenticatedUser(req)

    if (!authorization || !user) {
      return jsonResponse({ error: 'Unauthorized' }, 401)
    }

    const body = (await req.json()) as ReflectRequest
    const entryId = body.entryId?.trim()

    if (!entryId || !uuidPattern.test(entryId)) {
      return jsonResponse({ error: 'Valid entryId is required' }, 400)
    }

    const entry = await fetchOwnEntry(entryId, authorization)

    if (!entry || entry.user_id !== user.id) {
      return jsonResponse({ error: 'Entry not found' }, 404)
    }

    const reflectionResult = await reflectWithConfiguredProvider(entry)

    if ('error' in reflectionResult) {
      return jsonResponse(
        { error: reflectionResult.error },
        reflectionResult.status,
      )
    }

    const reflectionRow = await upsertReflection(
      user.id,
      entry,
      reflectionResult.reflection,
      reflectionResult.model,
      authorization,
    )

    return jsonResponse(reflectionRow)
  } catch (error) {
    return jsonResponse(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Could not reflect on this entry.',
      },
      502,
    )
  }
})
