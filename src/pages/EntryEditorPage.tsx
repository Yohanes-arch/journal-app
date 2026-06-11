import type { Editor, JSONContent } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import Placeholder from '@tiptap/extension-placeholder'
import { EditorContent, useEditor } from '@tiptap/react'
import { BubbleMenu, FloatingMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import {
  Bold,
  Code2,
  Heading2,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  MessageSquareQuote,
  Minus,
  Pilcrow,
  Save,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import {
  createEntry,
  deleteEntry,
  fetchEntry,
  updateEntry,
} from '../lib/entries'
import {
  emptyRichContent,
  markdownFromHtml,
  markdownToStarterContent,
  plainTextFromJson,
  prepareJsonForStorage,
  withSignedImageUrls,
} from '../lib/editorContent'
import { createSignedImageUrl, uploadEntryImage } from '../lib/storage'
import { supabase } from '../lib/supabase'
import type { AiSuggestion, Entry, EntryInput, Mood } from '../types'
import { moodOptions } from '../types'

const today = new Date().toISOString().slice(0, 10)
const newDraftIdKey = 'reflect-draft-new-entry-id'
const aiAssistEnabled = import.meta.env.VITE_AI_ASSIST_ENABLED === 'true'

const JournalImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      storagePath: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-storage-path'),
        renderHTML: (attributes) =>
          attributes.storagePath
            ? { 'data-storage-path': attributes.storagePath }
            : {},
      },
    }
  },
})

type DraftState = {
  title: string
  body_json: JSONContent
  mood: Mood
  tags: string[]
  tagText: string
  entry_date: string
  is_favorite: boolean
}

type StoredDraftState = Partial<DraftState> & {
  body_markdown?: string
}

function getNewEntryId() {
  const existingId = localStorage.getItem(newDraftIdKey)

  if (existingId) {
    return existingId
  }

  const nextId = crypto.randomUUID()
  localStorage.setItem(newDraftIdKey, nextId)
  return nextId
}

function emptyDraft(): DraftState {
  return {
    title: '',
    body_json: emptyRichContent,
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

function draftFromStored(stored: StoredDraftState): DraftState {
  const base = emptyDraft()
  const tags = stored.tags ?? base.tags

  return {
    ...base,
    ...stored,
    body_json:
      stored.body_json ??
      markdownToStarterContent(stored.body_markdown ?? ''),
    tags,
    tagText: stored.tagText ?? tags.join(', '),
  }
}

function draftFromEntry(entry: Entry): DraftState {
  return {
    title: entry.title,
    body_json: entry.body_json ?? markdownToStarterContent(entry.body_markdown),
    mood: entry.mood,
    tags: entry.tags,
    tagText: entry.tags.join(', '),
    entry_date: entry.entry_date,
    is_favorite: entry.is_favorite,
  }
}

function readStoredDraft(key: string) {
  const stored = localStorage.getItem(key)

  if (!stored) {
    return null
  }

  try {
    return draftFromStored(JSON.parse(stored) as StoredDraftState)
  } catch {
    return null
  }
}

function shouldShowSlashMenu(activeEditor: Editor) {
  const { selection } = activeEditor.state

  if (!selection.empty) {
    return false
  }

  const textBeforeCursor = selection.$from.parent.textBetween(
    0,
    selection.$from.parentOffset,
    '\n',
    '\n',
  )

  return textBeforeCursor.endsWith('/')
}

export function EntryEditorPage() {
  const { id } = useParams()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const { user } = useAuth()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [entryId] = useState(() => id ?? getNewEntryId())
  const draftKey = `reflect-draft-${entryId}`
  const [draft, setDraft] = useState<DraftState>(() => emptyDraft())
  const [hydrated, setHydrated] = useState(false)
  const [loading, setLoading] = useState(isEditing)
  const [saving, setSaving] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [status, setStatus] = useState('')
  const [aiSuggestion, setAiSuggestion] = useState<AiSuggestion | null>(null)
  const [aiLoading, setAiLoading] = useState(false)

  const editor = useEditor({
    extensions: [
      StarterKit,
      JournalImage.configure({
        allowBase64: false,
        HTMLAttributes: {
          class: 'journal-image',
        },
      }),
      Placeholder.configure({
        placeholder: 'Let the thought arrive slowly...',
      }),
    ],
    content: emptyRichContent,
    editorProps: {
      attributes: {
        class: 'journal-editor-surface',
      },
    },
    onUpdate: ({ editor: activeEditor }) => {
      setDraft((current) => ({
        ...current,
        body_json: activeEditor.getJSON(),
      }))
    },
  })

  const hydrateDraft = useCallback(async (nextDraft: DraftState) => {
    try {
      const bodyJson = await withSignedImageUrls(
        nextDraft.body_json,
        createSignedImageUrl,
      )

      return {
        ...nextDraft,
        body_json: bodyJson,
      }
    } catch {
      setStatus('Some images could not load. Text is still available.')
      return nextDraft
    }
  }, [])

  useEffect(() => {
    if (!editor) {
      return
    }

    let canceled = false

    async function loadDraft() {
      setHydrated(false)
      setLoading(Boolean(id))

      const storedDraft = readStoredDraft(draftKey)

      if (storedDraft) {
        const nextDraft = await hydrateDraft(storedDraft)

        if (canceled) {
          return
        }

        setDraft(nextDraft)
        editor.commands.setContent(nextDraft.body_json, { emitUpdate: false })
        setStatus('Saved locally')
        setLoading(false)
        setHydrated(true)
        return
      }

      if (!id) {
        editor.commands.setContent(emptyRichContent, { emitUpdate: false })
        setDraft(emptyDraft())
        setLoading(false)
        setHydrated(true)
        return
      }

      try {
        const entry = await fetchEntry(id)
        const nextDraft = await hydrateDraft(draftFromEntry(entry))

        if (canceled) {
          return
        }

        setDraft(nextDraft)
        editor.commands.setContent(nextDraft.body_json, { emitUpdate: false })
      } catch (error: unknown) {
        setStatus(error instanceof Error ? error.message : 'Could not load entry.')
      } finally {
        if (!canceled) {
          setLoading(false)
          setHydrated(true)
        }
      }
    }

    void loadDraft()

    return () => {
      canceled = true
    }
  }, [draftKey, editor, hydrateDraft, id])

  useEffect(() => {
    if (!hydrated) {
      return
    }

    const timeout = window.setTimeout(() => {
      localStorage.setItem(draftKey, JSON.stringify(draft))

      if (!saving) {
        setStatus('Saved locally')
      }
    }, 700)

    return () => window.clearTimeout(timeout)
  }, [draft, draftKey, hydrated, saving])

  const bodyText = useMemo(() => {
    if (!editor) {
      return plainTextFromJson(draft.body_json)
    }

    return editor.getText().trim()
  }, [draft.body_json, editor])

  function updateDraft<K extends keyof DraftState>(key: K, value: DraftState[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function handleMoodChange(event: ChangeEvent<HTMLSelectElement>) {
    updateDraft('mood', event.target.value as Mood)
  }

  function runEditorCommand(command: () => boolean) {
    command()
  }

  function slashChain() {
    if (!editor) {
      return null
    }

    const cursor = editor.state.selection.from

    return editor
      .chain()
      .focus()
      .deleteRange({ from: Math.max(cursor - 1, 1), to: cursor })
  }

  async function insertUploadedImage(file: File) {
    if (!editor || !user) {
      setStatus('Sign in before adding images.')
      return
    }

    if (!file.type.startsWith('image/')) {
      setStatus('Choose an image file.')
      return
    }

    setUploadingImage(true)
    setStatus('Uploading image...')

    try {
      const storagePath = await uploadEntryImage(user.id, entryId, file)
      const signedUrl = await createSignedImageUrl(storagePath)

      editor
        .chain()
        .focus()
        .insertContent({
          type: 'image',
          attrs: {
            src: signedUrl,
            alt: file.name,
            storagePath,
          },
        })
        .run()
      setStatus('Image added. Saved locally')
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not upload image. Try again.',
      )
    } finally {
      setUploadingImage(false)
    }
  }

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (file) {
      void insertUploadedImage(file)
    }
  }

  async function saveEntry() {
    if (!editor) {
      return
    }

    setSaving(true)
    setStatus('Saving...')

    const bodyJson = prepareJsonForStorage(editor.getJSON())
    const bodyHtml = editor.getHTML()
    const bodyMarkdown = markdownFromHtml(bodyHtml)
    const input: EntryInput = {
      id: id ? undefined : entryId,
      title: draft.title.trim() || 'Untitled reflection',
      body_markdown: bodyMarkdown,
      body_json: bodyJson,
      body_html: bodyHtml,
      body_text: editor.getText().trim(),
      mood: draft.mood,
      tags: normalizeTags(draft.tagText),
      entry_date: draft.entry_date,
      is_favorite: draft.is_favorite,
    }

    try {
      const saved = id ? await updateEntry(id, input) : await createEntry(input)
      localStorage.removeItem(draftKey)

      if (!id) {
        localStorage.removeItem(newDraftIdKey)
      }

      setStatus('Synced')
      navigate(`/entries/${saved.id}`, { replace: true })
    } catch (error) {
      setStatus(
        error instanceof Error
          ? `Save failed, retry. ${error.message}`
          : 'Save failed, retry.',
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
    if (!editor) {
      return
    }

    setAiLoading(true)
    setStatus('')

    try {
      const { data, error } = await supabase.functions.invoke<AiSuggestion>(
        'ai-assist-entry',
        {
          body: {
            title: draft.title,
            bodyMarkdown: markdownFromHtml(editor.getHTML()),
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

          <div className="journal-editor">
            <BubbleMenu
              className="floating-format-menu"
              editor={editor}
              options={{ placement: 'top', offset: 10 }}
            >
              <button
                className={editor?.isActive('bold') ? 'active' : ''}
                onClick={() =>
                  runEditorCommand(() => editor?.chain().focus().toggleBold().run() ?? false)
                }
                title="Bold"
                type="button"
              >
                <Bold size={15} />
              </button>
              <button
                className={editor?.isActive('italic') ? 'active' : ''}
                onClick={() =>
                  runEditorCommand(
                    () => editor?.chain().focus().toggleItalic().run() ?? false,
                  )
                }
                title="Italic"
                type="button"
              >
                <Italic size={15} />
              </button>
              <button
                className={editor?.isActive('blockquote') ? 'active' : ''}
                onClick={() =>
                  runEditorCommand(
                    () => editor?.chain().focus().toggleBlockquote().run() ?? false,
                  )
                }
                title="Quote"
                type="button"
              >
                <MessageSquareQuote size={15} />
              </button>
            </BubbleMenu>

            <FloatingMenu
              className="floating-format-menu floating-line-menu slash-command-menu"
              editor={editor}
              options={{ placement: 'left-start', offset: 14 }}
              shouldShow={({ editor: activeEditor }) =>
                shouldShowSlashMenu(activeEditor)
              }
            >
              <button
                onClick={() => slashChain()?.setParagraph().run()}
                title="Text"
                type="button"
              >
                <Pilcrow size={15} />
                <span>Text</span>
              </button>
              <button
                onClick={() => slashChain()?.toggleHeading({ level: 2 }).run()}
                title="Heading"
                type="button"
              >
                <Heading2 size={15} />
                <span>Heading</span>
              </button>
              <button
                onClick={() => slashChain()?.toggleBulletList().run()}
                title="Bullet list"
                type="button"
              >
                <List size={15} />
                <span>Bullet list</span>
              </button>
              <button
                onClick={() => slashChain()?.toggleOrderedList().run()}
                title="Numbered list"
                type="button"
              >
                <ListOrdered size={15} />
                <span>Numbered list</span>
              </button>
              <button
                onClick={() => slashChain()?.toggleBlockquote().run()}
                title="Quote"
                type="button"
              >
                <MessageSquareQuote size={15} />
                <span>Quote</span>
              </button>
              <button
                onClick={() => slashChain()?.toggleCodeBlock().run()}
                title="Code block"
                type="button"
              >
                <Code2 size={15} />
                <span>Code block</span>
              </button>
              <button
                disabled={uploadingImage}
                onClick={() => {
                  slashChain()?.run()
                  fileInputRef.current?.click()
                }}
                title="Image"
                type="button"
              >
                <ImagePlus size={15} />
                <span>Image</span>
              </button>
              <button
                onClick={() => slashChain()?.setHorizontalRule().run()}
                title="Divider"
                type="button"
              >
                <Minus size={15} />
                <span>Divider</span>
              </button>
            </FloatingMenu>

            <EditorContent editor={editor} />
            <input
              accept="image/*"
              className="hidden-file-input"
              onChange={handleImageChange}
              ref={fileInputRef}
              type="file"
            />
          </div>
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

          {aiAssistEnabled ? (
            <div className="assist-panel">
              <Sparkles size={18} />
              <h2>Quiet assist</h2>
              <p>
                Suggest a title, mood, tags, and one follow-up question. Nothing
                changes unless you apply it.
              </p>
              <button
                className="secondary-button full-width"
                disabled={aiLoading || !bodyText}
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
                  <button
                    className="text-button"
                    onClick={applySuggestion}
                    type="button"
                  >
                    Apply title, mood, and tags
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {status ? <p className="form-message">{status}</p> : null}
        </aside>
      </section>
    </main>
  )
}
