import JSZip from 'jszip'
import { exportEntriesAsMarkdown } from './entries'
import { storagePathsFromJson } from './editorContent'
import { createSignedImageUrl } from './storage'
import type { AiConversation, AiMessage, Entry, EntryReflection } from '../types'

export async function buildJournalArchive(
  entries: Entry[],
  reflections: EntryReflection[] = [],
  conversations: AiConversation[] = [],
  messages: AiMessage[] = [],
) {
  const zip = new JSZip()
  const warnings: string[] = []
  const serializedEntries = JSON.stringify(entries, null, 2)
  const serializedReflections = JSON.stringify(reflections, null, 2)
  const serializedConversations = JSON.stringify(conversations, null, 2)
  const serializedMessages = JSON.stringify(messages, null, 2)
  const markdown = exportEntriesAsMarkdown(entries, reflections)

  zip.file('entries.json', serializedEntries || '[]')
  zip.file('entry_reflections.json', serializedReflections || '[]')
  zip.file('ai_conversations.json', serializedConversations || '[]')
  zip.file('ai_messages.json', serializedMessages || '[]')
  zip.file('entries.md', markdown || '# Reflect Journal\n\nNo entries yet.')

  const attachmentPaths = new Set(
    entries.flatMap((entry) =>
      entry.body_json ? storagePathsFromJson(entry.body_json) : [],
    ),
  )

  for (const path of attachmentPaths) {
    try {
      const signedUrl = await createSignedImageUrl(path)
      const response = await fetch(signedUrl)

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      zip.file(`attachments/${path}`, await response.blob())
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error'
      warnings.push(`${path}: ${message}`)
    }
  }

  if (warnings.length) {
    zip.file(
      'export-warnings.txt',
      [
        'Reflect could not export these private attachments:',
        '',
        ...warnings,
      ].join('\n'),
    )
  }

  return zip.generateAsync({ type: 'blob' })
}
