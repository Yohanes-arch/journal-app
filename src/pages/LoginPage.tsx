import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { BookOpen, Sparkles } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { isSupabaseConfigured } from '../lib/supabase'

export function LoginPage() {
  const { session, signIn, signUp } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (session) {
    return <Navigate to="/timeline" replace />
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setMessage('')

    try {
      if (mode === 'signin') {
        await signIn(email, password)
      } else {
        await signUp(email, password)
        setMessage('Account created. Check email if confirmation is enabled.')
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Authentication failed.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-copy">
        <span className="eyebrow">
          <Sparkles size={16} />
          Reflect Digital Mindfulness
        </span>
        <h1>Your private place to notice what matters.</h1>
        <p>
          A slow journal for daily writing, mood patterns, memory lane moments,
          and gentle AI suggestions that keep your voice intact.
        </p>
      </section>

      <section className="auth-panel">
        <BookOpen size={28} />
        <h2>{mode === 'signin' ? 'Welcome back' : 'Create your sanctuary'}</h2>

        {!isSupabaseConfigured ? (
          <div className="notice">
            Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to
            `.env.local`, then restart the dev server.
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="auth-form">
          <label>
            Email
            <input
              autoComplete="email"
              disabled={!isSupabaseConfigured || submitting}
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label>
            Password
            <input
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              disabled={!isSupabaseConfigured || submitting}
              minLength={6}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          <button
            className="primary-button full-width"
            disabled={!isSupabaseConfigured || submitting}
            type="submit"
          >
            {submitting
              ? 'Working...'
              : mode === 'signin'
                ? 'Sign in'
                : 'Create account'}
          </button>
        </form>

        {message ? <p className="form-message">{message}</p> : null}

        <button
          className="text-button"
          onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
          type="button"
        >
          {mode === 'signin'
            ? 'Need an account? Create one'
            : 'Already have an account? Sign in'}
        </button>
      </section>
    </main>
  )
}
