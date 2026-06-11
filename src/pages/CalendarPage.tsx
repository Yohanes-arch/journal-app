import { ChevronLeft, ChevronRight, Edit3, Star } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { fetchEntries } from '../lib/entries'
import type { Entry, Mood } from '../types'
import { moodOptions } from '../types'

const moodScores: Record<Mood, number> = {
  anxious: 2,
  grateful: 5,
  heavy: 1,
  joyful: 5,
  reflective: 3,
  serene: 4,
}

function dateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function monthLabel(date: Date) {
  return date.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })
}

function primaryMood(entries: Entry[]) {
  if (!entries.length) {
    return null
  }

  const counts = new Map<Mood, number>()

  for (const entry of entries) {
    counts.set(entry.mood, (counts.get(entry.mood) ?? 0) + 1)
  }

  const [mood] = [...counts.entries()].sort((a, b) => {
    if (b[1] !== a[1]) {
      return b[1] - a[1]
    }

    return moodScores[b[0]] - moodScores[a[0]]
  })[0]

  return moodOptions.find((option) => option.value === mood)?.label ?? mood
}

function calendarDays(month: Date) {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = new Date(firstDay)
  start.setDate(firstDay.getDate() - firstDay.getDay())

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)

    return {
      date,
      isCurrentMonth: date.getMonth() === month.getMonth(),
      key: dateKey(date),
    }
  })
}

export function CalendarPage() {
  const navigate = useNavigate()
  const [entries, setEntries] = useState<Entry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [month, setMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })

  useEffect(() => {
    fetchEntries()
      .then(setEntries)
      .catch((requestError: unknown) => {
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Could not load calendar.',
        )
      })
      .finally(() => setLoading(false))
  }, [])

  const entriesByDate = useMemo(() => {
    const map = new Map<string, Entry[]>()

    for (const entry of entries) {
      map.set(entry.entry_date, [...(map.get(entry.entry_date) ?? []), entry])
    }

    return map
  }, [entries])

  const days = useMemo(() => calendarDays(month), [month])

  function moveMonth(offset: number) {
    setMonth((current) => {
      const next = new Date(current)
      next.setMonth(current.getMonth() + offset)
      return next
    })
  }

  return (
    <main className="page calendar-page">
      <header className="page-header">
        <span className="eyebrow">Calendar</span>
        <div className="page-header-row">
          <div>
            <h1>Browse your days by rhythm.</h1>
            <p>Each square is a small doorway back into a day.</p>
          </div>
          <Link
            className="primary-button"
            to={`/entries/new?date=${dateKey(new Date())}`}
          >
            <Edit3 size={17} />
            New entry
          </Link>
        </div>
      </header>

      {error ? <div className="notice error">{error}</div> : null}
      {loading ? <div className="quiet-line">Opening calendar...</div> : null}

      <section className="calendar-shell">
        <div className="calendar-toolbar">
          <button
            className="icon-button"
            onClick={() => moveMonth(-1)}
            title="Previous month"
            type="button"
          >
            <ChevronLeft size={18} />
          </button>
          <h2>{monthLabel(month)}</h2>
          <button
            className="icon-button"
            onClick={() => moveMonth(1)}
            title="Next month"
            type="button"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <div className="calendar-weekdays" aria-hidden="true">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="calendar-grid">
          {days.map((day) => {
            const dayEntries = entriesByDate.get(day.key) ?? []
            const mood = primaryMood(dayEntries)
            const hasFavorite = dayEntries.some((entry) => entry.is_favorite)

            return (
              <button
                className={day.isCurrentMonth ? 'calendar-day' : 'calendar-day muted'}
                key={day.key}
                onClick={() => navigate(`/timeline?date=${day.key}`)}
                type="button"
              >
                <span>{day.date.getDate()}</span>
                {dayEntries.length ? (
                  <strong>{dayEntries.length} entr{dayEntries.length > 1 ? 'ies' : 'y'}</strong>
                ) : null}
                {mood ? <small>{mood}</small> : null}
                {hasFavorite ? (
                  <small className="calendar-favorite">
                    <Star size={12} fill="currentColor" />
                    Favorite
                  </small>
                ) : null}
              </button>
            )
          })}
        </div>
      </section>
    </main>
  )
}
