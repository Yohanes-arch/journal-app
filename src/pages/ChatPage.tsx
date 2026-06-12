import {
  FileText,
  MessageCircle,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  deleteAiConversation,
  fetchAiConversations,
  fetchAiMessages,
  generateEntryDraft,
  sendChatMessage,
} from '../lib/aiChat'
import type { AiConversation, AiMessage, GeneratedEntryDraft } from '../types'

function formatConversationDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
  }).format(new Date(value))
}

function previewText(conversation: AiConversation) {
  if (conversation.generated_draft_json?.summary) {
    return conversation.generated_draft_json.summary
  }

  if (conversation.accepted_entry_id) {
    return 'Saved as journal entry'
  }

  return conversation.status === 'drafted'
    ? 'Draft ready for review'
    : 'Conversation in progress'
}

export function ChatPage() {
  const navigate = useNavigate()
  const threadRef = useRef<HTMLDivElement | null>(null)
  const [conversations, setConversations] = useState<AiConversation[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null,
  )
  const [messages, setMessages] = useState<AiMessage[]>([])
  const [composer, setComposer] = useState('')
  const [draft, setDraft] = useState<GeneratedEntryDraft | null>(null)
  const [loading, setLoading] = useState(true)
  const [threadLoading, setThreadLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const [error, setError] = useState('')

  const activeConversation = useMemo(
    () =>
      conversations.find((conversation) => conversation.id === activeConversationId) ??
      null,
    [activeConversationId, conversations],
  )
  const hasUserMessage = messages.some((message) => message.role === 'user')
  const activeDraft = draft ?? activeConversation?.generated_draft_json ?? null

  async function refreshConversations(nextActiveId = activeConversationId) {
    const nextConversations = await fetchAiConversations()
    setConversations(nextConversations)

    if (nextActiveId) {
      const stillExists = nextConversations.some(
        (conversation) => conversation.id === nextActiveId,
      )

      if (stillExists) {
        setActiveConversationId(nextActiveId)
        return nextConversations
      }
    }

    const fallbackId = nextConversations[0]?.id ?? null
    setActiveConversationId(fallbackId)

    if (!fallbackId) {
      setMessages([])
      setDraft(null)
    }

    return nextConversations
  }

  useEffect(() => {
    let canceled = false

    async function loadConversations() {
      setLoading(true)
      setError('')

      try {
        const nextConversations = await fetchAiConversations()

        if (!canceled) {
          setConversations(nextConversations)
          setActiveConversationId(nextConversations[0]?.id ?? null)
        }
      } catch (requestError) {
        if (!canceled) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load chats.',
          )
        }
      } finally {
        if (!canceled) {
          setLoading(false)
        }
      }
    }

    void loadConversations()

    return () => {
      canceled = true
    }
  }, [])

  useEffect(() => {
    if (!activeConversationId) {
      return
    }

    let canceled = false

    async function loadMessages() {
      setThreadLoading(true)
      setError('')

      try {
        const nextMessages = await fetchAiMessages(activeConversationId!)

        if (!canceled) {
          setMessages(nextMessages)
          setDraft(null)
        }
      } catch (requestError) {
        if (!canceled) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load chat messages.',
          )
        }
      } finally {
        if (!canceled) {
          setThreadLoading(false)
        }
      }
    }

    void loadMessages()

    return () => {
      canceled = true
    }
  }, [activeConversationId])

  useEffect(() => {
    threadRef.current?.scrollTo({
      top: threadRef.current.scrollHeight,
      behavior: 'smooth',
    })
  }, [messages, sending])

  function startNewChat() {
    setActiveConversationId(null)
    setMessages([])
    setDraft(null)
    setComposer('')
    setError('')
  }

  async function submitMessage() {
    const message = composer.trim()

    if (!message || sending) {
      return
    }

    setSending(true)
    setComposer('')
    setError('')

    try {
      const response = await sendChatMessage(activeConversationId, message)
      setActiveConversationId(response.conversation.id)
      setMessages(response.messages)
      setDraft(response.conversation.generated_draft_json)
      await refreshConversations(response.conversation.id)
    } catch (requestError) {
      const messageError =
        requestError instanceof Error
          ? requestError.message
          : 'Could not send this message.'
      setError(messageError)

      try {
        const nextConversations = await refreshConversations(activeConversationId)
        const nextActiveId =
          activeConversationId ?? nextConversations[0]?.id ?? null

        if (nextActiveId) {
          setActiveConversationId(nextActiveId)
          setMessages(await fetchAiMessages(nextActiveId))
        }
      } catch {
        // Keep original provider error visible.
      }
    } finally {
      setSending(false)
    }
  }

  async function createDraft() {
    if (!activeConversationId || !hasUserMessage || drafting) {
      return
    }

    setDrafting(true)
    setError('')

    try {
      const response = await generateEntryDraft(activeConversationId)
      setDraft(response.draft)
      await refreshConversations(response.conversation.id)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not create a journal draft.',
      )
    } finally {
      setDrafting(false)
    }
  }

  async function removeConversation(conversationId: string) {
    if (!window.confirm('Delete this chat permanently?')) {
      return
    }

    setError('')

    try {
      await deleteAiConversation(conversationId)
      const nextConversations = conversations.filter(
        (conversation) => conversation.id !== conversationId,
      )
      setConversations(nextConversations)

      if (activeConversationId === conversationId) {
        setActiveConversationId(nextConversations[0]?.id ?? null)
        setMessages([])
        setDraft(null)
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not delete chat.',
      )
    }
  }

  function openDraftInEditor() {
    if (!activeConversationId) {
      return
    }

    navigate(`/entries/new?draftConversationId=${activeConversationId}`)
  }

  return (
    <main className="page chat-page">
      <header className="page-header">
        <span className="eyebrow">AI Chat</span>
        <div className="page-header-row">
          <div>
            <h1>Talk it through, then shape the entry.</h1>
            <p>
              Chat is saved in Reflect. Sending or generating shares this
              conversation with the configured AI provider.
            </p>
          </div>
          <button className="primary-button" onClick={startNewChat} type="button">
            <Plus size={17} />
            New chat
          </button>
        </div>
      </header>

      {error ? <div className="notice error">{error}</div> : null}

      <section className="chat-shell">
        <aside className="chat-list" aria-label="Saved chats">
          {loading ? <p className="quiet-line">Loading chats...</p> : null}
          {!loading && conversations.length === 0 ? (
            <div className="chat-empty">
              <MessageCircle size={20} />
              <p>No chats yet. Start with what is on your mind.</p>
            </div>
          ) : null}
          {conversations.map((conversation) => (
            <button
              className={`chat-list-item ${
                conversation.id === activeConversationId ? 'active' : ''
              }`}
              key={conversation.id}
              onClick={() => setActiveConversationId(conversation.id)}
              type="button"
            >
              <span>
                <strong>{conversation.title}</strong>
                <small>{previewText(conversation)}</small>
              </span>
              <em>{formatConversationDate(conversation.updated_at)}</em>
            </button>
          ))}
        </aside>

        <section className="chat-workspace">
          <div className="chat-thread" ref={threadRef}>
            {threadLoading ? (
              <div className="quiet-line">Loading messages...</div>
            ) : null}

            {!threadLoading && messages.length === 0 ? (
              <div className="chat-welcome">
                <Sparkles size={26} />
                <h2>Start messy. Reflect will help hold the shape.</h2>
                <p>
                  Share a thought, situation, or feeling. The AI will ask gentle
                  follow-up questions before making an editable journal draft.
                </p>
              </div>
            ) : null}

            {messages.map((message) => (
              <article className={`chat-bubble ${message.role}`} key={message.id}>
                <span>{message.role === 'user' ? 'You' : 'Reflect'}</span>
                <p>{message.content}</p>
              </article>
            ))}

            {sending ? (
              <article className="chat-bubble assistant">
                <span>Reflect</span>
                <p>Thinking with you...</p>
              </article>
            ) : null}
          </div>

          <form
            className="chat-composer"
            onSubmit={(event) => {
              event.preventDefault()
              void submitMessage()
            }}
          >
            <textarea
              onChange={(event) => setComposer(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  void submitMessage()
                }
              }}
              placeholder="Write what is on your mind..."
              rows={3}
              value={composer}
            />
            <button
              className="primary-button"
              disabled={!composer.trim() || sending}
              type="submit"
            >
              <Send size={17} />
              {sending ? 'Sending...' : 'Send'}
            </button>
          </form>

          <div className="chat-draft-panel">
            <div>
              <span className="eyebrow">Journal Draft</span>
              <h2>Turn this conversation into an entry.</h2>
              <p>
                Reflect creates an editable draft only. You decide what to keep
                before saving.
              </p>
            </div>
            {activeDraft ? (
              <article className="draft-preview">
                <FileText size={18} />
                <div>
                  <strong>{activeDraft.title}</strong>
                  <p>{activeDraft.summary}</p>
                  <small>
                    {activeDraft.entry_date} · {activeDraft.mood} ·{' '}
                    {activeDraft.tags.join(', ') || 'no tags'}
                  </small>
                </div>
              </article>
            ) : null}
            <div className="chat-draft-actions">
              <button
                className="secondary-button"
                disabled={!activeConversationId || !hasUserMessage || drafting}
                onClick={createDraft}
                type="button"
              >
                <Sparkles size={17} />
                {drafting ? 'Creating draft...' : 'Create journal draft'}
              </button>
              {activeDraft ? (
                <button
                  className="primary-button"
                  onClick={openDraftInEditor}
                  type="button"
                >
                  <FileText size={17} />
                  Open in editor
                </button>
              ) : null}
              {activeConversationId ? (
                <button
                  className="icon-button danger"
                  onClick={() => void removeConversation(activeConversationId)}
                  title="Delete chat"
                  type="button"
                >
                  <Trash2 size={18} />
                </button>
              ) : null}
            </div>
          </div>
        </section>
      </section>
    </main>
  )
}
