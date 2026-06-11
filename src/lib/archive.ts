import JSZip from 'jszip'
import { exportEntriesAsMarkdown } from './entries'
import { storagePathsFromJson } from './editorContent'
import { createSignedImageUrl } from './storage'
import type { Entry } from '../types'

export async function buildJournalArchive(entries: Entry[]) {
  const zip = new JSZip()
  const warnings: string[] = []
  const serializedEntries = JSON.stringify(entries, null, 2)
  const markdown = exportEntriesAsMarkdown(entries)

  zip.file('entries.json', serializedEntries || '[]')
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
