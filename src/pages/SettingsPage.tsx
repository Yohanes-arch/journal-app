import {
  Archive,
  Download,
  GitMerge,
  Moon,
  Pencil,
  Shield,
  Sun,
  Tags,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { buildJournalArchive } from '../lib/archive'
import {
  fetchAiConversations,
  fetchAllAiMessages,
} from '../lib/aiChat'
import {
  fetchEntries,
  exportEntriesAsMarkdown,
  updateEntryTags,
} from '../lib/entries'
import { fetchEntryReflections } from '../lib/reflections'
import { supabase } from '../lib/supabase'
import { useTheme } from '../hooks/useTheme'
import type { Entry } from '../types'

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function normalizeTag(tag: string) {
  return tag.trim()
}

function tagKey(tag: string) {
  return normalizeTag(tag).toLowerCase()
}

function dedupeTags(tags: string[]) {
  const seen = new Set<string>()

  return tags
    .map(normalizeTag)
    .filter(Boolean)
    .filter((tag) => {
      const key = tagKey(tag)

      if (seen.has(key)) {
        return false
      }

      seen.add(key)
      return true
    })
}

function hasTag(entry: Entry, tag: string) {
  const key = tagKey(tag)
  return entry.tags.some((entryTag) => tagKey(entryTag) === key)
}

function replaceTag(tags: string[], source: string, target: string) {
  const sourceKey = tagKey(source)
  return dedupeTags(
    tags.map((tag) => (tagKey(tag) === sourceKey ? normalizeTag(target) : tag)),
  )
}

function removeTag(tags: string[], source: string) {
  const sourceKey = tagKey(source)
  return dedupeTags(tags.filter((tag) => tagKey(tag) !== sourceKey))
}

export function SettingsPage() {
  const { theme, setTheme } = useTheme()
  const [entries, setEntries] = useState<Entry[]>([])
  const [message, setMessage] = useState('')
  const [purgeText, setPurgeText] = useState('')
  const [renameSource, setRenameSource] = useState('')
  const [renameTarget, setRenameTarget] = useState('')
  const [mergeSource, setMergeSource] = useState('')
  const [mergeTarget, setMergeTarget] = useState('')
  const [deleteTagName, setDeleteTagName] = useState('')
  const [working, setWorking] = useState(false)

  useEffect(() => {
    fetchEntries()
      .then(setEntries)
      .catch((error: unknown) => {
        setMessage(
          error instanceof Error ? error.message : 'Could not load settings data.',
        )
      })
  }, [])

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>()

    for (const entry of entries) {
      for (const tag of entry.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1)
      }
    }

    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [entries])

  const renameCount = entries.filter((entry) => hasTag(entry, renameSource)).length
  const mergeCount = entries.filter((entry) => hasTag(entry, mergeSource)).length
  const deleteCount = entries.filter((entry) => hasTag(entry, deleteTagName)).length

  async function refreshEntries() {
    setEntries(await fetchEntries())
  }

  async function exportMarkdown() {
    setMessage('')
    const latestEntries = await fetchEntries()
    const reflections = await fetchEntryReflections()
    const markdown = exportEntriesAsMarkdown(latestEntries, reflections)
    const blob = new Blob([markdown || '# Reflect Journal\n\nNo entries yet.'], {
      type: 'text/markdown;charset=utf-8',
    })
    downloadBlob(blob, `reflect-journal-${new Date().toISOString().slice(0, 10)}.md`)
    setEntries(latestEntries)
    setMessage('Markdown archive downloaded')
  }

  async function exportArchive() {
    setWorking(true)
    setMessage('Building archive...')

    try {
      const latestEntries = await fetchEntries()
      const reflections = await fetchEntryReflections()
      const conversations = await fetchAiConversations()
      const messages = await fetchAllAiMessages()
      const blob = await buildJournalArchive(
        latestEntries,
        reflections,
        conversations,
        messages,
      )
      downloadBlob(
        blob,
        `reflect-journal-archive-${new Date().toISOString().slice(0, 10)}.zip`,
      )
      setEntries(latestEntries)
      setMessage('ZIP archive downloaded')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not export archive.')
    } finally {
      setWorking(false)
    }
  }

  async function applyTagChange(
    source: string,
    target: string | null,
    transform: (tags: string[]) => string[],
    successMessage: string,
  ) {
    const sourceTag = normalizeTag(source)
    const targetTag = target === null ? null : normalizeTag(target)

    if (!sourceTag || (target !== null && !targetTag)) {
      setMessage('Choose non-empty tag names.')
      return
    }

    if (targetTag && tagKey(sourceTag) === tagKey(targetTag)) {
      setMessage('Choose two different tag names.')
      return
    }

    const affected = entries.filter((entry) => hasTag(entry, sourceTag))

    if (!affected.length) {
      setMessage('No entries use that tag.')
      return
    }

    setWorking(true)
    setMessage('')

    try {
      await Promise.all(
        affected.map((entry) => updateEntryTags(entry.id, transform(entry.tags))),
      )
      await refreshEntries()
      setMessage(successMessage)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update tags.')
    } finally {
      setWorking(false)
    }
  }

  async function purgeJournalData() {
    if (purgeText !== 'DELETE') {
      setMessage('Type DELETE to confirm purge.')
      return
    }

    const { error } = await supabase
      .from('entries')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000')

    if (error) {
      setMessage(error.message)
      return
    }

    setMessage('Journal entries purged. Account remains active.')
    setPurgeText('')
    setEntries([])
  }

  return (
    <main className="page settings-page">
      <header className="page-header">
        <span className="eyebrow">Settings</span>
        <h1>Manage your sanctuary and data privacy.</h1>
      </header>

      <section className="settings-list">
        <article className="settings-row">
          <div>
            <h2>Appearance</h2>
            <p>Switch between light and dark modes.</p>
          </div>
          <div className="segmented-control" aria-label="Theme">
            <button
              className={theme === 'light' ? 'active' : ''}
              onClick={() => setTheme('light')}
              type="button"
            >
              <Sun size={16} />
              Light
            </button>
            <button
              className={theme === 'dark' ? 'active' : ''}
              onClick={() => setTheme('dark')}
              type="button"
            >
              <Moon size={16} />
              Dark
            </button>
          </div>
        </article>

        <article className="settings-row">
          <div>
            <h2>Export data</h2>
            <p>Download entries as Markdown or a ZIP archive with rich data.</p>
          </div>
          <div className="settings-actions">
            <button
              className="secondary-button"
              disabled={working}
              onClick={exportMarkdown}
              type="button"
            >
              <Download size={17} />
              Markdown
            </button>
            <button
              className="secondary-button"
              disabled={working}
              onClick={exportArchive}
              type="button"
            >
              <Archive size={17} />
              Export archive
            </button>
          </div>
        </article>

        <article className="settings-row tag-manager-row">
          <div>
            <h2>Tag management</h2>
            <p>Rename, merge, or delete tags across existing entries.</p>
            <div className="tag-cloud">
              {tagCounts.length ? (
                tagCounts.map(([tag, count]) => (
                  <span key={tag}>
                    <Tags size={12} />
                    {tag} ({count})
                  </span>
                ))
              ) : (
                <span>No tags yet</span>
              )}
            </div>
          </div>

          <div className="tag-tools">
            <label>
              Rename tag
              <input
                onChange={(event) => setRenameSource(event.target.value)}
                placeholder="Current tag"
                value={renameSource}
              />
              <input
                onChange={(event) => setRenameTarget(event.target.value)}
                placeholder="New tag"
                value={renameTarget}
              />
            </label>
            <button
              className="secondary-button"
              disabled={working}
              onClick={() =>
                applyTagChange(
                  renameSource,
                  renameTarget,
                  (tags) => replaceTag(tags, renameSource, renameTarget),
                  `Renamed tag in ${renameCount} entries`,
                )
              }
              type="button"
            >
              <Pencil size={16} />
              Rename {renameCount ? `(${renameCount})` : ''}
            </button>

            <label>
              Merge tag
              <input
                onChange={(event) => setMergeSource(event.target.value)}
                placeholder="Source tag"
                value={mergeSource}
              />
              <input
                onChange={(event) => setMergeTarget(event.target.value)}
                placeholder="Target tag"
                value={mergeTarget}
              />
            </label>
            <button
              className="secondary-button"
              disabled={working}
              onClick={() =>
                applyTagChange(
                  mergeSource,
                  mergeTarget,
                  (tags) => replaceTag(tags, mergeSource, mergeTarget),
                  `Merged tag in ${mergeCount} entries`,
                )
              }
              type="button"
            >
              <GitMerge size={16} />
              Merge {mergeCount ? `(${mergeCount})` : ''}
            </button>

            <label>
              Delete tag
              <input
                onChange={(event) => setDeleteTagName(event.target.value)}
                placeholder="Tag to remove"
                value={deleteTagName}
              />
            </label>
            <button
              className="danger-button"
              disabled={working}
              onClick={() =>
                applyTagChange(
                  deleteTagName,
                  null,
                  (tags) => removeTag(tags, deleteTagName),
                  `Deleted tag from ${deleteCount} entries`,
                )
              }
              type="button"
            >
              <Trash2 size={16} />
              Delete {deleteCount ? `(${deleteCount})` : ''}
            </button>
          </div>
        </article>

        <article className="settings-row">
          <div>
            <h2>Security</h2>
            <p>
              Supabase row-level security keeps entries scoped to your account.
              Passcode and biometric lock are planned after v3.
            </p>
          </div>
          <Shield size={24} />
        </article>

        <article className="settings-row danger-zone">
          <div>
            <h2>Purge history</h2>
            <p>Delete all journal entries. Your auth account remains active.</p>
            <input
              onChange={(event) => setPurgeText(event.target.value)}
              placeholder="Type DELETE"
              value={purgeText}
            />
          </div>
          <button
            className="danger-button"
            disabled={working}
            onClick={purgeJournalData}
            type="button"
          >
            <Trash2 size={17} />
            Delete entries
          </button>
        </article>
      </section>

      {message ? <p className="form-message">{message}</p> : null}
      <p className="quote-line">“The unexamined life is not worth living.” — Socrates</p>
    </main>
  )
}
