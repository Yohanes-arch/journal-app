import {
  completeWithConfiguredProvider,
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

type ChatRequest = {
  conversationId?: string
  message?: string
}

type AuthUser = {
  id: string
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

function normalizeOptionalUuid(value: unknown) {
  if (typeof value !== 'string') {
    return { id: null, invalid: false }
  }

  const id = value.trim()

  if (!id || id === 'null' || id === 'undefined') {
    return { id: null, invalid: false }
  }

  return uuidPattern.test(id) ? { id, invalid: false } : { id: null, invalid: true }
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

function titleFromMessage(message: string) {
  const title = message.replace(/\s+/g, ' ').trim().slice(0, 72)
  return title || 'New chat'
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

async function createConversation(
  userId: string,
  title: string,
  authorization: string,
) {
  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const response = await fetch(`${supabaseUrl}/rest/v1/ai_conversations`, {
    method: 'POST',
    headers: {
      ...requestHeaders(authorization),
      Prefer: 'return=representation',
    },
    body: JSON.stringify({ user_id: userId, title }),
  })

  if (!response.ok) {
    throw new Error(`Conversation create failed with ${response.status}`)
  }

  const rows = (await response.json()) as AiConversationRecord[]
  return rows[0]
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

async function insertMessage(
  conversationId: string,
  userId: string,
  role: 'user' | 'assistant',
  content: string,
  authorization: string,
  metadata: Record<string, unknown> = {},
) {
  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const response = await fetch(`${supabaseUrl}/rest/v1/ai_messages`, {
    method: 'POST',
    headers: {
      ...requestHeaders(authorization),
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      conversation_id: conversationId,
      user_id: userId,
      role,
      content,
      metadata,
    }),
  })

  if (!response.ok) {
    throw new Error(`Message insert failed with ${response.status}`)
  }

  const rows = (await response.json()) as AiMessageRecord[]
  return rows[0]
}

function chatSystemPrompt() {
  return [
    'You are Reflect, a calm journal companion.',
    'Help the user unpack their thoughts through gentle conversation.',
    'Ask at most one open follow-up question at a time.',
    'Do not diagnose, prescribe, judge, or claim certainty about feelings.',
    'Keep replies concise, warm, and grounded in the user voice.',
    'Do not create the final journal entry in chat; a separate action will do that.',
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

    const body = (await req.json()) as ChatRequest
    const message = body.message?.trim()
    const conversationIdResult = normalizeOptionalUuid(body.conversationId)
    const conversationId = conversationIdResult.id

    if (!message || message.length > 4000) {
      return jsonResponse(
        { error: 'Message is required and must be under 4000 characters.' },
        400,
      )
    }

    if (conversationIdResult.invalid) {
      return jsonResponse({ error: 'Valid conversationId is required.' }, 400)
    }

    let conversation = conversationId
      ? await fetchConversation(conversationId, authorization)
      : null

    if (conversationId && (!conversation || conversation.user_id !== user.id)) {
      return jsonResponse({ error: 'Conversation not found' }, 404)
    }

    if (!conversation) {
      conversation = await createConversation(
        user.id,
        titleFromMessage(message),
        authorization,
      )
    }

    await insertMessage(
      conversation.id,
      user.id,
      'user',
      message,
      authorization,
    )

    const history = await fetchMessages(conversation.id, authorization)
    const providerMessages: AiMessageInput[] = history
      .slice(-18)
      .map((item) => ({
        role: item.role,
        content: item.content,
      }))
    const aiResult = await completeWithConfiguredProvider({
      systemPrompt: chatSystemPrompt(),
      messages: providerMessages,
      maxTokens: 900,
      temperature: 0.55,
    })

    if ('error' in aiResult) {
      return jsonResponse({ error: aiResult.error }, aiResult.status)
    }

    await insertMessage(
      conversation.id,
      user.id,
      'assistant',
      aiResult.content,
      authorization,
      { model: aiResult.model },
    )

    const updatedConversation = await updateConversation(
      conversation.id,
      {
        provider_model: aiResult.model,
        status: conversation.status === 'accepted' ? 'accepted' : 'active',
      },
      authorization,
    )
    const messages = await fetchMessages(conversation.id, authorization)

    return jsonResponse({ conversation: updatedConversation, messages })
  } catch (error) {
    return jsonResponse(
      {
        error:
          error instanceof Error ? error.message : 'Could not continue chat.',
      },
      502,
    )
  }
})
