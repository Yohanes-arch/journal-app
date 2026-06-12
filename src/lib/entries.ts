import { supabase } from './supabase'
import type { Entry, EntryInput, EntryReflection, Mood } from '../types'

export type EntryFilters = {
  search: string
  mood: Mood | 'all'
  date: string
  tag: string
}

export async function fetchEntries() {
  const { data, error } = await supabase
    .from('entries')
    .select('*')
    .order('entry_date', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) {
    throw error
  }

  return (data ?? []) as Entry[]
}

export async function fetchEntry(id: string) {
  const { data, error } = await supabase
    .from('entries')
    .select('*')
    .eq('id', id)
    .single()

  if (error) {
    throw error
  }

  return data as Entry
}

export async function createEntry(input: EntryInput) {
  const { data, error } = await supabase
    .from('entries')
    .insert(input)
    .select('*')
    .single()

  if (error) {
    throw error
  }

  return data as Entry
}

export async function updateEntry(id: string, input: EntryInput) {
  const { data, error } = await supabase
    .from('entries')
    .update(input)
    .eq('id', id)
    .select('*')
    .single()

  if (error) {
    throw error
  }

  return data as Entry
}

export async function deleteEntry(id: string) {
  const { error } = await supabase.from('entries').delete().eq('id', id)

  if (error) {
    throw error
  }
}

export async function updateEntryTags(id: string, tags: string[]) {
  const { data, error } = await supabase
    .from('entries')
    .update({ tags })
    .eq('id', id)
    .select('*')
    .single()

  if (error) {
    throw error
  }

  return data as Entry
}

export function filterEntries(entries: Entry[], filters: EntryFilters) {
  const normalizedSearch = filters.search.trim().toLowerCase()
  const normalizedTag = filters.tag.trim().toLowerCase()

  return entries.filter((entry) => {
    const searchableBody = entry.body_text ?? entry.body_markdown
    const matchesSearch =
      !normalizedSearch ||
      entry.title.toLowerCase().includes(normalizedSearch) ||
      searchableBody.toLowerCase().includes(normalizedSearch) ||
      entry.tags.some((tag) => tag.toLowerCase().includes(normalizedSearch))
    const matchesMood = filters.mood === 'all' || entry.mood === filters.mood
    const matchesDate = !filters.date || entry.entry_date === filters.date
    const matchesTag =
      !normalizedTag ||
      entry.tags.some((tag) => tag.toLowerCase().includes(normalizedTag))

    return matchesSearch && matchesMood && matchesDate && matchesTag
  })
}

export function exportEntriesAsMarkdown(
  entries: Entry[],
  reflections: EntryReflection[] = [],
) {
  const sorted = [...entries].sort((a, b) =>
    a.entry_date.localeCompare(b.entry_date),
  )
  const reflectionsByEntry = new Map(
    reflections.map((reflection) => [reflection.entry_id, reflection]),
  )

  return sorted
    .map((entry) => {
      const tags = entry.tags.length
        ? entry.tags.map((tag) => `#${tag}`).join(' ')
        : 'None'
      const reflection = reflectionsByEntry.get(entry.id)?.reflection_json
      const reflectionMarkdown = reflection
        ? [
            '',
            '## AI Reflection',
            '',
            `**What I notice:** ${reflection.mirror}`,
            '',
            `**Possible feelings:** ${reflection.feelings.join(', ') || 'None'}`,
            '',
            `**Patterns:** ${reflection.patterns.join(', ') || 'None'}`,
            '',
            `**Question:** ${reflection.question}`,
            '',
            `**Tiny next step:** ${reflection.tiny_step}`,
          ]
        : []

      return [
        `# ${entry.title || 'Untitled reflection'}`,
        '',
        `- Date: ${entry.entry_date}`,
        `- Mood: ${entry.mood}`,
        `- Tags: ${tags}`,
        '',
        entry.body_markdown || entry.body_text || '',
        ...reflectionMarkdown,
      ].join('\n')
    })
    .join('\n\n---\n\n')
}
