import {
  Bold,
  Italic,
  MessageSquareQuote,
  Save,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  createEntry,
  deleteEntry,
  fetchEntry,
  updateEntry,
} from '../lib/entries'
import { supabase } from '../lib/supabase'
import type { AiSuggestion, EntryInput, Mood } from '../types'
import { moodOptions } from '../types'

const today = new Date().toISOString().slice(0, 10)

type DraftState = EntryInput & {
  tagText: string
}

function emptyDraft(): DraftState {
  return {
    title: '',
    body_markdown: '',
    mood: 'serene',
    tags: [],
    tagText: '',
    entry_date: today,
    is_favorite: false,
  }
}

function normalizeTags(tagText: string) {
  return tagText
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 8)
}

export function EntryEditorPage() {
  const { id } = useParams()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const bodyRef = useRef<HTMLTextAreaElement | null>(null)
  const draftKey = `reflect-draft-${id ?? 'new'}`
  const [draft, setDraft] = useState<DraftState>(() => emptyDraft())
  const [loading, setLoading] = useState(isEditing)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [aiSuggestion, setAiSuggestion] = useState<AiSuggestion | null>(null)
  const [aiLoading, setAiLoading] = useState(false)

  useEffect(() => {
    const stored = localStorage.getItem(draftKey)

    if (stored) {
      queueMicrotask(() => setDraft(JSON.parse(stored) as DraftState))
    }
  }, [draftKey])

  useEffect(() => {
    if (!id) {
      return
    }

    fetchEntry(id)
      .then((entry) => {
        setDraft({
          title: entry.title,
          body_markdown: entry.body_markdown,
          mood: entry.mood,
          tags: entry.tags,
          tagText: entry.tags.join(', '),
          entry_date: entry.entry_date,
          is_favorite: entry.is_favorite,
        })
      })
      .catch((error: unknown) => {
        setStatus(error instanceof Error ? error.message : 'Could not load entry.')
      })
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      localStorage.setItem(draftKey, JSON.stringify(draft))
      setStatus('Draft saved locally')
    }, 700)

    return () => window.clearTimeout(timeout)
  }, [draft, draftKey])

  const input = useMemo<EntryInput>(
    () => ({
      title: draft.title.trim() || 'Untitled reflection',
      body_markdown: draft.body_markdown.trim(),
      mood: draft.mood,
      tags: normalizeTags(draft.tagText),
      entry_date: draft.entry_date,
      is_favorite: draft.is_favorite,
    }),
    [draft],
  )

  function updateDraft<K extends keyof DraftState>(key: K, value: DraftState[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function handleMoodChange(event: ChangeEvent<HTMLSelectElement>) {
    updateDraft('mood', event.target.value as Mood)
  }

  function insertMarkdown(prefix: string, suffix = '') {
    const textarea = bodyRef.current

    if (!textarea) {
      updateDraft('body_markdown', `${draft.body_markdown}${prefix}${suffix}`)
      return
    }

    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = draft.body_markdown.slice(start, end)
    const nextBody = `${draft.body_markdown.slice(0, start)}${prefix}${selected}${suffix}${draft.body_markdown.slice(end)}`
    updateDraft('body_markdown', nextBody)
    requestAnimationFrame(() => textarea.focus())
  }

  async function saveEntry() {
    setSaving(true)
    setStatus('')

    try {
      const saved = id ? await updateEntry(id, input) : await createEntry(input)
      localStorage.removeItem(draftKey)
      setStatus('Entry saved to your timeline')
      navigate(`/entries/${saved.id}`, { replace: true })
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not save. Local draft is still here.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function removeEntry() {
    if (!id || !window.confirm('Delete this reflection permanently?')) {
      return
    }

    await deleteEntry(id)
    localStorage.removeItem(draftKey)
    navigate('/timeline')
  }

  async function askAi() {
    setAiLoading(true)
    setStatus('')

    try {
      const { data, error } = await supabase.functions.invoke<AiSuggestion>(
        'ai-assist-entry',
        {
          body: {
            title: draft.title,
            bodyMarkdown: draft.body_markdown,
            mood: draft.mood,
          },
        },
      )

      if (error) {
        throw error
      }

      setAiSuggestion(data ?? null)
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'AI assist is unavailable right now.',
      )
    } finally {
      setAiLoading(false)
    }
  }

  function applySuggestion() {
    if (!aiSuggestion) {
      return
    }

    setDraft((current) => ({
      ...current,
      title: aiSuggestion.title || current.title,
      mood: aiSuggestion.mood,
      tagText: aiSuggestion.tags.join(', '),
    }))
    setStatus('AI suggestion applied')
  }

  if (loading) {
    return <main className="page quiet-line">Loading entry...</main>
  }

  return (
    <main className="page editor-page">
      <header className="editor-header">
        <div>
          <span className="eyebrow">Entry: {draft.entry_date}</span>
          <h1>{isEditing ? 'Shape this reflection.' : 'What is present today?'}</h1>
        </div>
        <div className="editor-actions">
          <button
            className="icon-button"
            onClick={() => updateDraft('is_favorite', !draft.is_favorite)}
            title="Favorite"
            type="button"
          >
            <Star
              fill={draft.is_favorite ? 'currentColor' : 'none'}
              size={18}
            />
          </button>
          {id ? (
            <button
              className="icon-button danger"
              onClick={removeEntry}
              title="Delete"
              type="button"
            >
              <Trash2 size={18} />
            </button>
          ) : null}
          <button className="primary-button" disabled={saving} onClick={saveEntry}>
            <Save size={17} />
            {saving ? 'Saving...' : 'Save entry'}
          </button>
        </div>
      </header>

      <section className="editor-grid">
        <div className="editor-main">
          <input
            className="title-input"
            onChange={(event) => updateDraft('title', event.target.value)}
            placeholder="Title this moment"
            value={draft.title}
          />

          <div className="format-bar" aria-label="Markdown formatting">
            <button onClick={() => insertMarkdown('**', '**')} type="button">
              <Bold size={16} />
              Bold
            </button>
            <button onClick={() => insertMarkdown('*', '*')} type="button">
              <Italic size={16} />
              Italic
            </button>
            <button onClick={() => insertMarkdown('> ')} type="button">
              <MessageSquareQuote size={16} />
              Quote
            </button>
          </div>

          <textarea
            className="body-input"
            onChange={(event) => updateDraft('body_markdown', event.target.value)}
            placeholder="Let the thought arrive slowly..."
            ref={bodyRef}
            value={draft.body_markdown}
          />
        </div>

        <aside className="editor-aside">
          <label>
            Date
            <input
              onChange={(event) => updateDraft('entry_date', event.target.value)}
              type="date"
              value={draft.entry_date}
            />
          </label>
          <label>
            Mood
            <select onChange={handleMoodChange} value={draft.mood}>
              {moodOptions.map((mood) => (
                <option key={mood.value} value={mood.value}>
                  {mood.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tags
            <input
              onChange={(event) => updateDraft('tagText', event.target.value)}
              placeholder="mindfulness, nature"
              value={draft.tagText}
            />
          </label>

          <div className="assist-panel">
            <Sparkles size={18} />
            <h2>Quiet assist</h2>
            <p>
              Suggest a title, mood, tags, and one follow-up question. Nothing
              changes unless you apply it.
            </p>
            <button
              className="secondary-button full-width"
              disabled={aiLoading || !draft.body_markdown.trim()}
              onClick={askAi}
              type="button"
            >
              {aiLoading ? 'Listening...' : 'Suggest from entry'}
            </button>

            {aiSuggestion ? (
              <div className="ai-result">
                <strong>{aiSuggestion.title}</strong>
                <span>{aiSuggestion.mood}</span>
                <p>{aiSuggestion.reflection_question}</p>
                <button className="text-button" onClick={applySuggestion} type="button">
                  Apply title, mood, and tags
                </button>
              </div>
            ) : null}
          </div>

          {status ? <p className="form-message">{status}</p> : null}
        </aside>
      </section>
    </main>
  )
}
