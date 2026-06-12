import {
  completeWithConfiguredProvider,
  parseJsonText,
  type AiMessageInput,
} from '../_shared/aiProviders.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i
const moodValues = new Set([
  'serene',
  'joyful',
  'reflective',
  'heavy',
  'anxious',
  'grateful',
])

type DraftRequest = {
  conversationId?: string
}

type AuthUser = {
  id: string
}

type GeneratedEntryDraft = {
  title: string
  body_markdown: string
  mood: string
  tags: string[]
  entry_date: string
  summary: string
}

type AiConversationRecord = {
  id: string
  user_id: string
  title: string
  status: string
  generated_draft_json: unknown | null
  accepted_entry_id: string | null
  provider_model: string | null
  created_at: string
  updated_at: string
}

type AiMessageRecord = {
  id: string
  conversation_id: string
  user_id: string
  role: 'user' | 'assistant'
  content: string
  metadata: Record<string, unknown>
  created_at: string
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

function requestHeaders(authorization: string) {
  return {
    Authorization: authorization,
    apikey: requiredEnv('SUPABASE_ANON_KEY'),
    'Content-Type': 'application/json',
  }
}

async function getAuthenticatedUser(req: Request) {
  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const authorization = req.headers.get('Authorization')

  if (!authorization) {
    return null
  }

  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      Authorization: authorization,
      apikey: requiredEnv('SUPABASE_ANON_KEY'),
    },
  })

  if (!response.ok) {
    return null
  }

  return (await response.json()) as AuthUser
}

async function fetchConversation(id: string, authorization: string) {
  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const params = new URLSearchParams({
    id: `eq.${id}`,
    select: '*',
  })
  const response = await fetch(
    `${supabaseUrl}/rest/v1/ai_conversations?${params}`,
    {
      headers: requestHeaders(authorization),
    },
  )

  if (!response.ok) {
    throw new Error(`Conversation request failed with ${response.status}`)
  }

  const rows = (await response.json()) as AiConversationRecord[]
  return rows[0] ?? null
}

async function fetchMessages(conversationId: string, authorization: string) {
  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const params = new URLSearchParams({
    conversation_id: `eq.${conversationId}`,
    select: '*',
    order: 'created_at.asc',
  })
  const response = await fetch(`${supabaseUrl}/rest/v1/ai_messages?${params}`, {
    headers: requestHeaders(authorization),
  })

  if (!response.ok) {
    throw new Error(`Messages request failed with ${response.status}`)
  }

  return (await response.json()) as AiMessageRecord[]
}

async function updateConversation(
  conversationId: string,
  input: Partial<AiConversationRecord>,
  authorization: string,
) {
  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const response = await fetch(
    `${supabaseUrl}/rest/v1/ai_conversations?id=eq.${conversationId}`,
    {
      method: 'PATCH',
      headers: {
        ...requestHeaders(authorization),
        Prefer: 'return=representation',
      },
      body: JSON.stringify(input),
    },
  )

  if (!response.ok) {
    throw new Error(`Conversation update failed with ${response.status}`)
  }

  const rows = (await response.json()) as AiConversationRecord[]
  return rows[0]
}

function dateKey(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : new Date().toISOString().slice(0, 10)
}

function normalizeTags(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  const seen = new Set<string>()

  return value
    .filter((tag): tag is string => typeof tag === 'string')
    .map((tag) => tag.trim())
    .filter(Boolean)
    .filter((tag) => {
      const key = tag.toLowerCase()

      if (seen.has(key)) {
        return false
      }

      seen.add(key)
      return true
    })
    .slice(0, 8)
}

function normalizeDraft(value: unknown): GeneratedEntryDraft {
  if (!value || typeof value !== 'object') {
    throw new Error('Generated draft was not an object')
  }

  const record = value as Partial<GeneratedEntryDraft>
  const title =
    typeof record.title === 'string' && record.title.trim()
      ? record.title.trim().slice(0, 120)
      : 'Untitled reflection'
  const bodyMarkdown =
    typeof record.body_markdown === 'string' ? record.body_markdown.trim() : ''
  const mood =
    typeof record.mood === 'string' && moodValues.has(record.mood)
      ? record.mood
      : 'reflective'
  const summary =
    typeof record.summary === 'string' ? record.summary.trim().slice(0, 500) : ''

  if (!bodyMarkdown) {
    throw new Error('Generated draft missed body_markdown')
  }

  return {
    title,
    body_markdown: bodyMarkdown,
    mood,
    tags: normalizeTags(record.tags),
    entry_date: dateKey(record.entry_date),
    summary,
  }
}

function draftSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      title: {
        type: 'string',
        description: 'Concise journal entry title.',
      },
      body_markdown: {
        type: 'string',
        description: 'Polished first-person Markdown journal entry.',
      },
      mood: {
        type: 'string',
        enum: [...moodValues],
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
      },
      entry_date: {
        type: 'string',
        description: 'Date in YYYY-MM-DD format.',
      },
      summary: {
        type: 'string',
        description: 'One sentence summary of the generated draft.',
      },
    },
    required: [
      'title',
      'body_markdown',
      'mood',
      'tags',
      'entry_date',
      'summary',
    ],
  }
}

function draftJsonInstruction() {
  return [
    'Return only valid JSON with this exact shape:',
    '{"title":"string","body_markdown":"string","mood":"serene|joyful|reflective|heavy|anxious|grateful","tags":["string"],"entry_date":"YYYY-MM-DD","summary":"string"}',
    'No markdown fences, commentary, or extra keys.',
  ].join(' ')
}

function draftSystemPrompt() {
  return [
    'You are Reflect, a careful journal drafting assistant.',
    'Turn the saved conversation into one editable first-person journal entry.',
    'Preserve the user voice and concrete details.',
    'Do not invent events, diagnoses, or certainty about emotions.',
    'Use gentle, grounded language and a calm reflective tone.',
  ].join(' ')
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

    const body = (await req.json()) as DraftRequest
    const conversationId = body.conversationId?.trim()

    if (!conversationId || !uuidPattern.test(conversationId)) {
      return jsonResponse({ error: 'Valid conversationId is required.' }, 400)
    }

    const conversation = await fetchConversation(conversationId, authorization)

    if (!conversation || conversation.user_id !== user.id) {
      return jsonResponse({ error: 'Conversation not found' }, 404)
    }

    const messages = await fetchMessages(conversation.id, authorization)
    const hasUserMessage = messages.some((message) => message.role === 'user')

    if (!hasUserMessage) {
      return jsonResponse({ error: 'Write in chat before creating a draft.' }, 400)
    }

    const providerMessages: AiMessageInput[] = messages.slice(-30).map((item) => ({
      role: item.role,
      content: item.content,
    }))
    const aiResult = await completeWithConfiguredProvider({
      systemPrompt: draftSystemPrompt(),
      messages: providerMessages,
      maxTokens: 1400,
      temperature: 0.35,
      json: {
        instruction: draftJsonInstruction(),
        schemaName: 'journal_entry_draft',
        schema: draftSchema(),
      },
    })

    if ('error' in aiResult) {
      return jsonResponse({ error: aiResult.error }, aiResult.status)
    }

    let draft: GeneratedEntryDraft

    try {
      draft = normalizeDraft(parseJsonText(aiResult.content))
    } catch (error) {
      return jsonResponse(
        {
          error:
            error instanceof Error
              ? error.message
              : 'Could not parse generated draft.',
        },
        502,
      )
    }

    const updatedConversation = await updateConversation(
      conversation.id,
      {
        generated_draft_json: draft,
        provider_model: aiResult.model,
        status: 'drafted',
      },
      authorization,
    )

    return jsonResponse({ conversation: updatedConversation, draft })
  } catch (error) {
    return jsonResponse(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Could not create a journal draft.',
      },
      502,
    )
  }
})
