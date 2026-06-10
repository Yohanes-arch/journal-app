import { Download, Moon, Shield, Sun, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { fetchEntries, exportEntriesAsMarkdown } from '../lib/entries'
import { supabase } from '../lib/supabase'
import { useTheme } from '../hooks/useTheme'

export function SettingsPage() {
  const { theme, setTheme } = useTheme()
  const [message, setMessage] = useState('')
  const [purgeText, setPurgeText] = useState('')

  async function exportMarkdown() {
    setMessage('')
    const entries = await fetchEntries()
    const markdown = exportEntriesAsMarkdown(entries)
    const blob = new Blob([markdown || '# Reflect Journal\n\nNo entries yet.'], {
      type: 'text/markdown;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `reflect-journal-${new Date().toISOString().slice(0, 10)}.md`
    link.click()
    URL.revokeObjectURL(url)
    setMessage('Markdown archive downloaded')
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
            <p>Download all journal entries in Markdown format.</p>
          </div>
          <button className="secondary-button" onClick={exportMarkdown} type="button">
            <Download size={17} />
            Request archive
          </button>
        </article>

        <article className="settings-row">
          <div>
            <h2>Security</h2>
            <p>
              Supabase row-level security keeps entries scoped to your account.
              Passcode and biometric lock are planned after v1.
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
          <button className="danger-button" onClick={purgeJournalData} type="button">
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
