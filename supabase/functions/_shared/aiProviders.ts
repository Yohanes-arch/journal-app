export type AiRole = 'user' | 'assistant'

export type AiMessageInput = {
  role: AiRole
  content: string
}

export type AiJsonConfig = {
  instruction: string
  schema: Record<string, unknown>
  schemaName: string
}

export type AiCompletionInput = {
  systemPrompt: string
  messages: AiMessageInput[]
  maxTokens?: number
  temperature?: number
  json?: AiJsonConfig
}

export type AiCompletionResult =
  | {
      content: string
      model: string
    }
  | {
      error: string
      status: number
    }

function stringifyError(value: unknown) {
  if (typeof value === 'string') {
    return value
  }

  if (value && typeof value === 'object') {
    const record = value as {
      error?: { message?: unknown; status?: unknown; code?: unknown }
      message?: unknown
      detail?: unknown
    }

    if (typeof record.error?.message === 'string') {
      return record.error.status
        ? `${record.error.status}: ${record.error.message}`
        : record.error.message
    }

    if (typeof record.message === 'string') {
      return record.message
    }

    if (typeof record.detail === 'string') {
      return record.detail
    }

    return JSON.stringify(value)
  }

  return 'Unknown error'
}

async function readPayload(response: Response) {
  const text = await response.text()

  if (!text) {
    return null
  }

  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    return text
  }
}

function parseChatText(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return ''
  }

  const choices = (payload as { choices?: unknown }).choices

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

function parseGeminiText(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return ''
  }

  const candidates = (payload as { candidates?: unknown }).candidates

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

function transcriptFromMessages(messages: AiMessageInput[]) {
  return messages
    .map((message) => `${message.role === 'user' ? 'User' : 'Reflect'}: ${message.content}`)
    .join('\n\n')
}

function selectProvider() {
  const configuredProvider = Deno.env.get('AI_REFLECTION_PROVIDER')?.toLowerCase()

  if (
    configuredProvider === 'nvidia' ||
    configuredProvider === 'openai' ||
    configuredProvider === 'gemini'
  ) {
    return configuredProvider
  }

  if (Deno.env.get('NVIDIA_API_KEY')) {
    return 'nvidia'
  }

  if (Deno.env.get('OPENAI_API_KEY')) {
    return 'openai'
  }

  return 'gemini'
}

function promptWithJsonInstruction(input: AiCompletionInput) {
  return input.json
    ? `${input.systemPrompt} ${input.json.instruction}`
    : input.systemPrompt
}

async function completeWithNvidia(
  input: AiCompletionInput,
): Promise<AiCompletionResult> {
  const apiKey = Deno.env.get('NVIDIA_API_KEY')

  if (!apiKey) {
    return { error: 'NVIDIA_API_KEY is not configured', status: 503 }
  }

  const model = Deno.env.get('NVIDIA_MODEL') ?? 'minimaxai/minimax-m3'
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
          { role: 'system', content: promptWithJsonInstruction(input) },
          ...input.messages,
        ],
        max_tokens: input.maxTokens ?? 900,
        temperature: input.temperature ?? 0.45,
        top_p: 0.95,
        stream: false,
      }),
    },
  )
  const payload = await readPayload(response)

  if (!response.ok) {
    return {
      error: `NVIDIA request failed (${response.status}): ${stringifyError(payload)}`,
      status: response.status,
    }
  }

  const content = parseChatText(payload)

  if (!content) {
    return { error: 'NVIDIA response was empty', status: 502 }
  }

  return { content, model: `nvidia/${model}` }
}

async function completeWithOpenAI(
  input: AiCompletionInput,
): Promise<AiCompletionResult> {
  const apiKey = Deno.env.get('OPENAI_API_KEY')

  if (!apiKey) {
    return { error: 'OPENAI_API_KEY is not configured', status: 503 }
  }

  const model = Deno.env.get('OPENAI_MODEL') ?? 'gpt-4o-mini'
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: promptWithJsonInstruction(input) },
      ...input.messages,
    ],
    temperature: input.temperature ?? 0.45,
    max_tokens: input.maxTokens ?? 900,
  }

  if (input.json) {
    body.response_format = {
      type: 'json_schema',
      json_schema: {
        name: input.json.schemaName,
        strict: true,
        schema: input.json.schema,
      },
    }
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const payload = await readPayload(response)

  if (!response.ok) {
    return {
      error: `OpenAI request failed (${response.status}): ${stringifyError(payload)}`,
      status: response.status,
    }
  }

  const content = parseChatText(payload)

  if (!content) {
    return { error: 'OpenAI response was empty', status: 502 }
  }

  return { content, model: `openai/${model}` }
}

async function completeWithGemini(
  input: AiCompletionInput,
): Promise<AiCompletionResult> {
  const apiKey = Deno.env.get('GEMINI_API_KEY')

  if (!apiKey) {
    return { error: 'GEMINI_API_KEY is not configured', status: 503 }
  }

  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash'
  const generationConfig: Record<string, unknown> = {
    temperature: input.temperature ?? 0.45,
    maxOutputTokens: input.maxTokens ?? 900,
  }

  if (input.json) {
    generationConfig.responseMimeType = 'application/json'
    generationConfig.responseSchema = input.json.schema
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
          parts: [{ text: promptWithJsonInstruction(input) }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: transcriptFromMessages(input.messages) }],
          },
        ],
        generationConfig,
      }),
    },
  )
  const payload = await readPayload(response)

  if (!response.ok) {
    return {
      error: `Gemini request failed (${response.status}): ${stringifyError(payload)}`,
      status: response.status,
    }
  }

  const content = parseGeminiText(payload)

  if (!content) {
    return { error: 'Gemini response was empty', status: 502 }
  }

  return { content, model: `gemini/${model}` }
}

export async function completeWithConfiguredProvider(
  input: AiCompletionInput,
): Promise<AiCompletionResult> {
  const provider = selectProvider()

  if (provider === 'nvidia') {
    return completeWithNvidia(input)
  }

  if (provider === 'openai') {
    return completeWithOpenAI(input)
  }

  return completeWithGemini(input)
}

export function parseJsonText(text: string) {
  const trimmed = text.trim()
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)

  return JSON.parse(fencedMatch?.[1] ?? trimmed) as unknown
}
