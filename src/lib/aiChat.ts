import { supabase } from './supabase'
import type { AiConversation, AiMessage, GeneratedEntryDraft } from '../types'

type ChatFunctionResponse = {
  conversation: AiConversation
  messages: AiMessage[]
}

type DraftFunctionResponse = {
  conversation: AiConversation
  draft: GeneratedEntryDraft
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i

function validUuid(value: string | null) {
  return Boolean(value && uuidPattern.test(value))
}

async function unwrapFunctionError(error: unknown, fallback: string) {
  const response = (error as { context?: unknown }).context

  if (response && typeof response === 'object' && 'json' in response) {
    const payload = (await (response as Response)
      .clone()
      .json()
      .catch(() => null)) as { error?: unknown } | null

    if (typeof payload?.error === 'string') {
      throw new Error(payload.error)
    }
  }

  if (error instanceof Error) {
    throw error
  }

  throw new Error(fallback)
}

export async function fetchAiConversations() {
  const { data, error } = await supabase
    .from('ai_conversations')
    .select('*')
    .order('updated_at', { ascending: false })

  if (error) {
    throw error
  }

  return (data ?? []) as AiConversation[]
}

export async function fetchAiConversation(id: string) {
  const { data, error } = await supabase
    .from('ai_conversations')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    throw error
  }

  return (data ?? null) as AiConversation | null
}

export async function fetchAiMessages(conversationId: string) {
  const { data, error } = await supabase
    .from('ai_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })

  if (error) {
    throw error
  }

  return (data ?? []) as AiMessage[]
}

export async function fetchAllAiMessages() {
  const { data, error } = await supabase
    .from('ai_messages')
    .select('*')
    .order('created_at', { ascending: true })

  if (error) {
    throw error
  }

  return (data ?? []) as AiMessage[]
}

export async function deleteAiConversation(id: string) {
  const { error } = await supabase.from('ai_conversations').delete().eq('id', id)

  if (error) {
    throw error
  }
}

export async function sendChatMessage(
  conversationId: string | null,
  message: string,
) {
  const body = validUuid(conversationId)
    ? { conversationId, message }
    : { message }
  const { data, error } = await supabase.functions.invoke<ChatFunctionResponse>(
    'chat-journal',
    {
      body,
    },
  )

  if (error) {
    await unwrapFunctionError(error, 'Could not continue chat.')
  }

  if (!data) {
    throw new Error('Chat response was empty.')
  }

  return data
}

export async function generateEntryDraft(conversationId: string) {
  if (!validUuid(conversationId)) {
    throw new Error('Choose a saved chat before creating a journal draft.')
  }

  const { data, error } = await supabase.functions.invoke<DraftFunctionResponse>(
    'conversation-to-entry',
    {
      body: { conversationId },
    },
  )

  if (error) {
    await unwrapFunctionError(error, 'Could not create a journal draft.')
  }

  if (!data) {
    throw new Error('Journal draft response was empty.')
  }

  return data
}

export async function markConversationAccepted(
  conversationId: string,
  entryId: string,
) {
  const { data, error } = await supabase
    .from('ai_conversations')
    .update({
      accepted_entry_id: entryId,
      status: 'accepted',
    })
    .eq('id', conversationId)
    .select('*')
    .single()

  if (error) {
    throw error
  }

  return data as AiConversation
}
