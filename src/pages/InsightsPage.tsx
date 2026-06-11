import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ArrowRight, CalendarClock, Flame, NotebookTabs, Waves } from 'lucide-react'
import { fetchEntries } from '../lib/entries'
import {
  currentStreak,
  memoryLane,
  primaryMood,
  trendData,
} from '../lib/insights'
import type { Entry } from '../types'

export function InsightsPage() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchEntries()
      .then(setEntries)
      .catch((requestError: unknown) => {
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Could not load insights.',
        )
      })
      .finally(() => setLoading(false))
  }, [])

  const stats = useMemo(
    () => ({
      total: entries.length,
      streak: currentStreak(entries),
      mood: primaryMood(entries),
      memory: memoryLane(entries),
      trend: trendData(entries),
    }),
    [entries],
  )

  return (
    <main className="page insights-page">
      <header className="page-header">
        <span className="eyebrow">Monthly Overview</span>
        <h1>A panoramic view of your internal landscape.</h1>
        <p>Finding patterns in the stillness.</p>
      </header>

      {error ? <div className="notice error">{error}</div> : null}
      {loading ? <div className="quiet-line">Reading the month...</div> : null}

      <section className="stat-grid">
        <article className="stat-card">
          <NotebookTabs size={20} />
          <span>Total entries</span>
          <strong>{stats.total}</strong>
        </article>
        <article className="stat-card">
          <Flame size={20} />
          <span>Current streak</span>
          <strong>{stats.streak} days</strong>
        </article>
        <article className="stat-card">
          <Waves size={20} />
          <span>Primary mood</span>
          <strong>{stats.mood}</strong>
        </article>
      </section>

      <section className="chart-panel">
        <div>
          <span className="eyebrow">Mood Trends</span>
          <h2>Last four weeks</h2>
        </div>
        <div className="chart-wrap">
          <ResponsiveContainer height={280} width="100%">
            <LineChart data={stats.trend}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" />
              <YAxis allowDecimals={false} domain={[0, 5]} />
              <Tooltip />
              <Line
                dataKey="moodLevel"
                name="Mood level"
                stroke="#56642b"
                strokeWidth={3}
                type="monotone"
              />
              <Line
                dataKey="entries"
                name="Entries"
                stroke="#969389"
                strokeWidth={2}
                type="monotone"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="memory-panel">
        <CalendarClock size={20} />
        <div>
          <span className="eyebrow">Memory Lane</span>
          {stats.memory ? (
            <>
              <h2>{stats.memory.title}</h2>
              <p>
                “{(stats.memory.body_text ?? stats.memory.body_markdown)
                  .replace(/\s+/g, ' ')
                  .slice(0, 180)}
                ...”
              </p>
              <Link className="text-button inline-link" to={`/entries/${stats.memory.id}`}>
                Read full entry
                <ArrowRight size={16} />
              </Link>
            </>
          ) : (
            <>
              <h2>No memory yet</h2>
              <p>Write a few entries and this space will surface older moments.</p>
            </>
          )}
        </div>
      </section>
    </main>
  )
}
