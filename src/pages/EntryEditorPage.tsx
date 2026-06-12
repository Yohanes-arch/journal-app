import type { Editor, JSONContent } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import Placeholder from '@tiptap/extension-placeholder'
import { EditorContent, useEditor } from '@tiptap/react'
import { BubbleMenu, FloatingMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import {
  AlertTriangle,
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
  Redo2,
  Save,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import {
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useNavigationGuard } from '../hooks/useNavigationGuard'
import {
  fetchAiConversation,
  markConversationAccepted,
} from '../lib/aiChat'
import {
  createEntry,
  deleteEntry,
  fetchEntry,
  updateEntry,
} from '../lib/entries'
import { entryTemplates } from '../lib/entryTemplates'
import {
  emptyRichContent,
  markdownFromHtml,
  markdownToStarterContent,
  normalizeRichContent,
  plainTextFromJson,
  prepareJsonForStorage,
  withSignedImageUrls,
} from '../lib/editorContent'
import {
  fetchEntryReflection,
  reflectEntry,
} from '../lib/reflections'
import { createSignedImageUrl, uploadEntryImage } from '../lib/storage'
import type {
  Entry,
  EntryInput,
  EntryReflection,
  GeneratedEntryDraft,
  Mood,
} from '../types'
import { moodOptions } from '../types'

const today = new Date().toISOString().slice(0, 10)
const newDraftIdKey = 'reflect-draft-new-entry-id'
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i

const syncStateLabels = {
  synced: 'Synced',
  dirty: 'Unsaved changes',
  local: 'Saved locally',
  saving: 'Saving...',
  failed: 'Save failed',
}

const moodValues = new Set(moodOptions.map((mood) => mood.value))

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

type EditorSyncState = 'synced' | 'dirty' | 'local' | 'saving' | 'failed'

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

type HistoryState = {
  canUndo: boolean
  canRedo: boolean
}

function isValidDateKey(value: string | null) {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value))
}

function isValidUuid(value: string | null) {
  return Boolean(value && uuidPattern.test(value))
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

function emptyDraft(entryDate = today): DraftState {
  return {
    title: '',
    body_json: emptyRichContent,
    mood: 'serene',
    tags: [],
    tagText: '',
    entry_date: entryDate,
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

function mergeTags(currentTagText: string, nextTags: string[]) {
  const merged = [...normalizeTags(currentTagText), ...nextTags]
  const seen = new Set<string>()

  return merged
    .filter((tag) => {
      const key = tag.toLowerCase()

      if (seen.has(key)) {
        return false
      }

      seen.add(key)
      return true
    })
    .slice(0, 8)
}

function cloneJson(content: JSONContent) {
  return JSON.parse(JSON.stringify(content)) as JSONContent
}

function normalizeMood(value: unknown): Mood {
  return typeof value === 'string' && moodValues.has(value as Mood)
    ? (value as Mood)
    : 'serene'
}

function normalizeEntryTags(tags: unknown) {
  return Array.isArray(tags)
    ? tags.filter((tag): tag is string => typeof tag === 'string')
    : []
}

function draftFromStored(stored: StoredDraftState): DraftState {
  const base = emptyDraft()
  const tags = normalizeEntryTags(stored.tags ?? base.tags)

  return {
    ...base,
    ...stored,
    body_json: normalizeRichContent(
      stored.body_json,
      stored.body_markdown ?? '',
    ),
    mood: normalizeMood(stored.mood),
    tags,
    tagText: stored.tagText ?? tags.join(', '),
    entry_date:
      typeof stored.entry_date === 'string' && isValidDateKey(stored.entry_date)
        ? stored.entry_date
        : base.entry_date,
    is_favorite: Boolean(stored.is_favorite),
  }
}

function draftFromEntry(entry: Entry): DraftState {
  const tags = normalizeEntryTags(entry.tags)

  return {
    title: entry.title ?? '',
    body_json: normalizeRichContent(entry.body_json, entry.body_markdown),
    mood: normalizeMood(entry.mood),
    tags,
    tagText: tags.join(', '),
    entry_date: isValidDateKey(entry.entry_date) ? entry.entry_date : today,
    is_favorite: Boolean(entry.is_favorite),
  }
}

function draftFromGeneratedEntryDraft(generatedDraft: GeneratedEntryDraft): DraftState {
  const tags = normalizeEntryTags(generatedDraft.tags)

  return {
    title: generatedDraft.title ?? '',
    body_json: markdownToStarterContent(generatedDraft.body_markdown),
    mood: normalizeMood(generatedDraft.mood),
    tags,
    tagText: tags.join(', '),
    entry_date: isValidDateKey(generatedDraft.entry_date)
      ? generatedDraft.entry_date
      : today,
    is_favorite: false,
  }
}

function setEditorContentSafely(
  activeEditor: Editor,
  content: JSONContent,
): JSONContent {
  try {
    activeEditor.commands.setContent(content, { emitUpdate: false })
    return content
  } catch {
    const fallbackContent = markdownToStarterContent(plainTextFromJson(content))

    try {
      activeEditor.commands.setContent(fallbackContent, { emitUpdate: false })
      return fallbackContent
    } catch {
      activeEditor.commands.setContent(emptyRichContent, { emitUpdate: false })
      return emptyRichContent
    }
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

function canLeaveEditor(syncState: EditorSyncState) {
  return !['dirty', 'local', 'failed'].includes(syncState)
}

export function EntryEditorPage() {
  const { id } = useParams()
  const isEditing = Boolean(id)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const requestedDate = searchParams.get('date')
  const initialEntryDate = isValidDateKey(requestedDate) ? requestedDate! : today
  const draftConversationParam = searchParams.get('draftConversationId')
  const draftConversationId = isValidUuid(draftConversationParam)
    ? draftConversationParam
    : null
  const { user } = useAuth()
  const { registerGuard } = useNavigationGuard()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const lastSyncedDraftRef = useRef<DraftState | null>(null)
  const mountedRef = useRef(false)
  const [newEntryId] = useState(() => getNewEntryId())
  const entryId = id ?? newEntryId
  const draftKey = `reflect-draft-${entryId}`
  const [draft, setDraft] = useState<DraftState>(() =>
    emptyDraft(initialEntryDate),
  )
  const [hydrated, setHydrated] = useState(false)
  const [loading, setLoading] = useState(isEditing)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [status, setStatus] = useState('')
  const [syncState, setSyncState] = useState<EditorSyncState>('synced')
  const [historyState, setHistoryState] = useState<HistoryState>({
    canRedo: false,
    canUndo: false,
  })
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    entryTemplates[0].id,
  )
  const [entryUpdatedAt, setEntryUpdatedAt] = useState<string | null>(null)
  const [reflection, setReflection] = useState<EntryReflection | null>(null)
  const [reflectionLoading, setReflectionLoading] = useState(false)
  const [reflecting, setReflecting] = useState(false)
  const [reflectionError, setReflectionError] = useState('')
  const hasUnsavedChanges = !canLeaveEditor(syncState)

  const markDirty = useCallback(() => {
    if (!hydrated) {
      return
    }

    setStatus('')
    setSyncState((current) => (current === 'saving' ? current : 'dirty'))
  }, [hydrated])

  function updateHistoryButtons(activeEditor: Editor) {
    if (
      !mountedRef.current ||
      activeEditor.isDestroyed ||
      !activeEditor.view
    ) {
      return
    }

    try {
      const nextHistoryState = {
        canRedo: activeEditor.can().chain().redo().run(),
        canUndo: activeEditor.can().chain().undo().run(),
      }

      setHistoryState((current) =>
        current.canRedo === nextHistoryState.canRedo &&
        current.canUndo === nextHistoryState.canUndo
          ? current
          : nextHistoryState,
      )
    } catch {
      setHistoryState((current) =>
        current.canRedo || current.canUndo
          ? { canRedo: false, canUndo: false }
          : current,
      )
    }
  }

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
    onTransaction: ({ editor: activeEditor }) =>
      updateHistoryButtons(activeEditor),
    onUpdate: ({ editor: activeEditor }) => {
      setDraft((current) => ({
        ...current,
        body_json: activeEditor.getJSON(),
      }))
      markDirty()
    },
  })

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
    }
  }, [])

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
    if (!hasUnsavedChanges) {
      return registerGuard(null)
    }

    return registerGuard(() => {
      const canLeave = window.confirm(
        'Discard unsaved changes and leave this entry?',
      )

      if (canLeave) {
        localStorage.removeItem(draftKey)

        if (!id) {
          localStorage.removeItem(newDraftIdKey)
        }
      }

      return canLeave
    })
  }, [draftKey, hasUnsavedChanges, id, registerGuard])

  useEffect(() => {
    if (!hasUnsavedChanges) {
      return
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasUnsavedChanges])

  useEffect(() => {
    if (!id) {
      return
    }

    let canceled = false

    async function loadReflection() {
      setReflectionLoading(true)
      setReflectionError('')

      try {
        const nextReflection = await fetchEntryReflection(id!)
        if (!canceled) {
          setReflection(nextReflection)
        }
      } catch (error: unknown) {
        if (!canceled) {
          setReflectionError(
            error instanceof Error
              ? error.message
              : 'Could not load AI reflection.',
          )
        }
      } finally {
        if (!canceled) {
          setReflectionLoading(false)
        }
      }
    }

    void loadReflection()

    return () => {
      canceled = true
    }
  }, [id])

  useEffect(() => {
    if (!editor) {
      return
    }

    let canceled = false

    async function loadDraft() {
      setHydrated(false)
      setLoading(Boolean(id || draftConversationId))
      setStatus('')

      if (!id && draftConversationId) {
        localStorage.removeItem(draftKey)
        const conversation = await fetchAiConversation(draftConversationId)
        const generatedDraft = conversation?.generated_draft_json

        if (!generatedDraft) {
          if (!canceled) {
            setStatus('Chat draft not found. Create a journal draft from chat first.')
            const nextDraft = emptyDraft(initialEntryDate)
            const bodyJson = setEditorContentSafely(editor, nextDraft.body_json)
            setDraft({ ...nextDraft, body_json: bodyJson })
            setSyncState('synced')
            setLoading(false)
            setHydrated(true)
          }
          return
        }

        const nextDraft = draftFromGeneratedEntryDraft(generatedDraft)
        const bodyJson = setEditorContentSafely(editor, nextDraft.body_json)

        if (canceled) {
          return
        }

        lastSyncedDraftRef.current = null
        setEntryUpdatedAt(null)
        setDraft({ ...nextDraft, body_json: bodyJson })
        setSyncState('dirty')
        setLoading(false)
        setHydrated(true)
        return
      }

      const storedDraft = readStoredDraft(draftKey)

      if (storedDraft) {
        if (id) {
          try {
            const entry = await fetchEntry(id)
            lastSyncedDraftRef.current = await hydrateDraft(draftFromEntry(entry))
            setEntryUpdatedAt(entry.updated_at)
          } catch {
            lastSyncedDraftRef.current = null
            setEntryUpdatedAt(null)
          }
        } else {
          lastSyncedDraftRef.current = null
          setEntryUpdatedAt(null)
        }

        const nextDraft = await hydrateDraft(storedDraft)

        if (canceled) {
          return
        }

        const bodyJson = setEditorContentSafely(editor, nextDraft.body_json)
        setDraft({ ...nextDraft, body_json: bodyJson })
        setSyncState('local')
        setLoading(false)
        setHydrated(true)
        return
      }

      if (!id) {
        const nextDraft = emptyDraft(initialEntryDate)
        lastSyncedDraftRef.current = null
        setEntryUpdatedAt(null)
        const bodyJson = setEditorContentSafely(editor, nextDraft.body_json)
        setDraft({ ...nextDraft, body_json: bodyJson })
        setSyncState('synced')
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

        const bodyJson = setEditorContentSafely(editor, nextDraft.body_json)
        const safeDraft = { ...nextDraft, body_json: bodyJson }
        lastSyncedDraftRef.current = safeDraft
        setEntryUpdatedAt(entry.updated_at)
        setDraft(safeDraft)
        setSyncState('synced')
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
  }, [draftConversationId, draftKey, editor, hydrateDraft, id, initialEntryDate])

  useEffect(() => {
    if (!hydrated || syncState === 'synced' || syncState === 'saving') {
      return
    }

    const timeout = window.setTimeout(() => {
      localStorage.setItem(draftKey, JSON.stringify(draft))

      if (syncState === 'dirty') {
        setSyncState('local')
      }
    }, 700)

    return () => window.clearTimeout(timeout)
  }, [draft, draftKey, hydrated, syncState])

  const bodyText = useMemo(() => {
    if (!editor) {
      return plainTextFromJson(draft.body_json)
    }

    return editor.getText().trim()
  }, [draft.body_json, editor])
  const activeReflection =
    id && reflection?.entry_id === id ? reflection : null
  const reflectionIsStale = Boolean(
    activeReflection &&
      entryUpdatedAt &&
      new Date(activeReflection.entry_updated_at_snapshot).getTime() <
        new Date(entryUpdatedAt).getTime(),
  )
  const canReflect =
    Boolean(id) &&
    Boolean(bodyText) &&
    !hasUnsavedChanges &&
    syncState !== 'saving' &&
    !reflecting

  function updateDraft<K extends keyof DraftState>(key: K, value: DraftState[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
    markDirty()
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
      setStatus('Image added')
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

    setSyncState('saving')
    setStatus('')

    const visibleBodyJson = editor.getJSON()
    const bodyJson = prepareJsonForStorage(visibleBodyJson)
    const bodyHtml = editor.getHTML()
    const bodyMarkdown = markdownFromHtml(bodyHtml)
    const tags = normalizeTags(draft.tagText)
    const input: EntryInput = {
      id: id ? undefined : entryId,
      title: draft.title.trim() || 'Untitled reflection',
      body_markdown: bodyMarkdown,
      body_json: bodyJson,
      body_html: bodyHtml,
      body_text: editor.getText().trim(),
      mood: draft.mood,
      tags,
      entry_date: draft.entry_date,
      is_favorite: draft.is_favorite,
    }

    try {
      const saved = id ? await updateEntry(id, input) : await createEntry(input)
      const syncedDraft: DraftState = {
        title: saved.title,
        body_json: visibleBodyJson,
        mood: saved.mood,
        tags: saved.tags,
        tagText: saved.tags.join(', '),
        entry_date: saved.entry_date,
        is_favorite: saved.is_favorite,
      }

      localStorage.removeItem(draftKey)
      lastSyncedDraftRef.current = syncedDraft
      setEntryUpdatedAt(saved.updated_at)
      setDraft(syncedDraft)
      setSyncState('synced')

      if (!id) {
        localStorage.removeItem(newDraftIdKey)
      }

      if (!id && draftConversationId) {
        await markConversationAccepted(draftConversationId, saved.id).catch(() => null)
      }

      navigate(`/entries/${saved.id}`, { replace: true })
    } catch (error) {
      setSyncState('failed')
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not sync this entry. Local draft is still here.',
      )
    }
  }

  async function cancelEntry() {
    if (
      hasUnsavedChanges &&
      !window.confirm('Discard unsaved changes and restore the synced entry?')
    ) {
      return
    }

    localStorage.removeItem(draftKey)

    if (!id) {
      localStorage.removeItem(newDraftIdKey)
      navigate('/timeline')
      return
    }

    let syncedDraft = lastSyncedDraftRef.current

    if (!syncedDraft) {
      setLoading(true)
      const entry = await fetchEntry(id)
      syncedDraft = await hydrateDraft(draftFromEntry(entry))
      lastSyncedDraftRef.current = syncedDraft
      setEntryUpdatedAt(entry.updated_at)
      setLoading(false)
    }

    const bodyJson = editor
      ? setEditorContentSafely(editor, syncedDraft.body_json)
      : syncedDraft.body_json
    syncedDraft = { ...syncedDraft, body_json: bodyJson }
    lastSyncedDraftRef.current = syncedDraft
    setDraft(syncedDraft)
    setSyncState('synced')
    setStatus('Changes discarded')
  }

  async function removeEntry() {
    if (!id || !window.confirm('Delete this reflection permanently?')) {
      return
    }

    await deleteEntry(id)
    localStorage.removeItem(draftKey)
    navigate('/timeline')
  }

  function applyTemplate() {
    const template = entryTemplates.find((item) => item.id === selectedTemplateId)

    if (!editor || !template) {
      return
    }

    if (
      bodyText &&
      hasUnsavedChanges &&
      !window.confirm('Replace current unsaved body with this template?')
    ) {
      return
    }

    const tags = mergeTags(draft.tagText, template.tags)

    editor.commands.setContent(cloneJson(template.content))
    setDraft((current) => ({
      ...current,
      body_json: cloneJson(template.content),
      mood: template.mood,
      tags,
      tagText: tags.join(', '),
    }))
    markDirty()
  }

  async function handleReflectEntry() {
    if (!id || !canReflect) {
      return
    }

    setReflecting(true)
    setReflectionError('')
    setStatus('')

    try {
      const nextReflection = await reflectEntry(id)
      setReflection(nextReflection)
      setStatus('AI reflection ready')
    } catch (error) {
      setReflectionError(
        error instanceof Error
          ? error.message
          : 'Could not reflect on this entry.',
      )
    } finally {
      setReflecting(false)
    }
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
          <div className="editor-sync-slot">
            {syncState === 'failed' ? (
              <button
                className="sync-pill failed"
                onClick={saveEntry}
                type="button"
              >
                {syncStateLabels[syncState]} · retry
              </button>
            ) : (
              <span className={`sync-pill ${syncState}`}>
                <span aria-hidden="true" />
                {syncStateLabels[syncState]}
              </span>
            )}
          </div>
          <div className="editor-command-actions">
            <button
              className="icon-button"
              disabled={!historyState.canUndo}
              onClick={() => editor?.chain().focus().undo().run()}
              title="Undo"
              type="button"
            >
              <Undo2 size={18} />
            </button>
            <button
              className="icon-button"
              disabled={!historyState.canRedo}
              onClick={() => editor?.chain().focus().redo().run()}
              title="Redo"
              type="button"
            >
              <Redo2 size={18} />
            </button>
            <button
              className="icon-button"
              onClick={cancelEntry}
              title="Cancel changes"
              type="button"
            >
              <X size={18} />
            </button>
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
            <button
              className="primary-button"
              disabled={syncState === 'saving'}
              onClick={saveEntry}
              type="button"
            >
              <Save size={17} />
              {syncState === 'saving' ? 'Saving...' : 'Save entry'}
            </button>
          </div>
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

          <section className="reflection-panel" aria-label="AI reflection">
            <div className="reflection-panel-header">
              <div>
                <span className="eyebrow">AI Reflection</span>
                <h2>A quiet mirror for this entry.</h2>
              </div>
              {reflectionIsStale ? (
                <span className="reflection-status stale">
                  <AlertTriangle size={15} />
                  Reflection may be outdated
                </span>
              ) : null}
            </div>

            {!id ? (
              <p>Save this entry first, then Reflect can mirror it back.</p>
            ) : null}

            {id && hasUnsavedChanges ? (
              <p>
                Save entry before reflecting so the AI provider reads the latest
                version.
              </p>
            ) : null}

            {id && reflectionLoading ? (
              <p>Loading AI reflection...</p>
            ) : null}

            {id && reflectionError ? (
              <p className="reflection-error">{reflectionError}</p>
            ) : null}

            {activeReflection ? (
              <div className="reflection-result">
                <p>{activeReflection.reflection_json.mirror}</p>
                <div>
                  <h3>Possible feelings</h3>
                  <div className="reflection-chip-row">
                    {activeReflection.reflection_json.feelings.map((feeling) => (
                      <span key={feeling}>{feeling}</span>
                    ))}
                  </div>
                </div>
                <div>
                  <h3>Patterns</h3>
                  <ul>
                    {activeReflection.reflection_json.patterns.map((pattern) => (
                      <li key={pattern}>{pattern}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3>Question</h3>
                  <p>{activeReflection.reflection_json.question}</p>
                </div>
                <div>
                  <h3>Tiny next step</h3>
                  <p>{activeReflection.reflection_json.tiny_step}</p>
                </div>
              </div>
            ) : null}

            {id ? (
              <div className="reflection-actions">
                <button
                  className="secondary-button"
                  disabled={!canReflect}
                  onClick={handleReflectEntry}
                  type="button"
                >
                  <Sparkles size={17} />
                  {reflecting
                    ? 'Reflecting...'
                    : activeReflection
                      ? 'Re-reflect'
                      : 'Reflect on this entry'}
                </button>
                <small>
                  Manual only. Clicking sends saved entry text to the configured
                  AI provider for this reflection.
                </small>
              </div>
            ) : null}
          </section>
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

          <div className="template-panel">
            <label>
              Template
              <select
                onChange={(event) => setSelectedTemplateId(event.target.value)}
                value={selectedTemplateId}
              >
                {entryTemplates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="secondary-button full-width"
              onClick={applyTemplate}
              type="button"
            >
              Apply template
            </button>
          </div>

          {status ? <p className="form-message">{status}</p> : null}
        </aside>
      </section>
    </main>
  )
}
