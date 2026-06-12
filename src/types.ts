import type { JSONContent } from '@tiptap/core'

export type Mood =
  | 'serene'
  | 'joyful'
  | 'reflective'
  | 'heavy'
  | 'anxious'
  | 'grateful'

export type Entry = {
  id: string
  user_id: string
  title: string
  body_markdown: string
  body_json: JSONContent | null
  body_html: string | null
  body_text: string | null
  mood: Mood
  tags: string[]
  entry_date: string
  is_favorite: boolean
  created_at: string
  updated_at: string
}

export type EntryInput = {
  id?: string
  title: string
  body_markdown: string
  body_json?: JSONContent | null
  body_html?: string | null
  body_text?: string | null
  mood: Mood
  tags: string[]
  entry_date: string
  is_favorite?: boolean
}

export type UserSettings = {
  user_id: string
  theme: 'light' | 'dark'
  export_format_default: 'markdown'
  reminder_time: string | null
}

export type EntryReflectionJson = {
  mirror: string
  feelings: string[]
  patterns: string[]
  question: string
  tiny_step: string
}

export type EntryReflection = {
  id: string
  entry_id: string
  user_id: string
  reflection_json: EntryReflectionJson
  entry_updated_at_snapshot: string
  model: string
  prompt_version: string
  created_at: string
  updated_at: string
}

export type AiConversationStatus = 'active' | 'drafted' | 'accepted' | 'archived'

export type GeneratedEntryDraft = {
  title: string
  body_markdown: string
  mood: Mood
  tags: string[]
  entry_date: string
  summary: string
}

export type AiConversation = {
  id: string
  user_id: string
  title: string
  status: AiConversationStatus
  generated_draft_json: GeneratedEntryDraft | null
  accepted_entry_id: string | null
  provider_model: string | null
  created_at: string
  updated_at: string
}

export type AiMessage = {
  id: string
  conversation_id: string
  user_id: string
  role: 'user' | 'assistant'
  content: string
  metadata: Record<string, unknown>
  created_at: string
}

export const moodOptions: Array<{
  value: Mood
  label: string
  icon: string
}> = [
  { value: 'serene', label: 'Serene', icon: 'self_improvement' },
  { value: 'joyful', label: 'Joyful', icon: 'wb_sunny' },
  { value: 'reflective', label: 'Reflective', icon: 'auto_stories' },
  { value: 'heavy', label: 'Heavy', icon: 'rainy' },
  { value: 'anxious', label: 'Anxious', icon: 'waves' },
  { value: 'grateful', label: 'Grateful', icon: 'local_florist' },
]
