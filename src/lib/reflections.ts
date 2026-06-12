import { supabase } from './supabase'
import type { EntryReflection } from '../types'

export async function fetchEntryReflection(entryId: string) {
  const { data, error } = await supabase
    .from('entry_reflections')
    .select('*')
    .eq('entry_id', entryId)
    .maybeSingle()

  if (error) {
    throw error
  }

  return (data ?? null) as EntryReflection | null
}

export async function fetchEntryReflections() {
  const { data, error } = await supabase
    .from('entry_reflections')
    .select('*')
    .order('updated_at', { ascending: false })

  if (error) {
    throw error
  }

  return (data ?? []) as EntryReflection[]
}

export async function reflectEntry(entryId: string) {
  const { data, error } = await supabase.functions.invoke<EntryReflection>(
    'reflect-entry',
    {
      body: { entryId },
    },
  )

  if (error) {
    const response = (error as { context?: unknown }).context

    if (response && typeof response === 'object' && 'json' in response) {
      const payload = (await (
        response as Response
      )
        .clone()
        .json()
        .catch(() => null)) as { error?: unknown } | null

      if (typeof payload?.error === 'string') {
        throw new Error(payload.error)
      }
    }

    throw error
  }

  if (!data) {
    throw new Error('AI reflection response was empty.')
  }

  return data
}
