import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Search, Smile, Tag } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'
import { EntryCard } from '../components/EntryCard'
import { fetchEntries, filterEntries, type EntryFilters } from '../lib/entries'
import type { Entry } from '../types'
import { moodOptions } from '../types'

export function TimelinePage() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [filters, setFilters] = useState<EntryFilters>({
    search: '',
    mood: 'all',
    date: '',
    tag: '',
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    fetchEntries()
      .then(setEntries)
      .catch((requestError: unknown) => {
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Could not load entries.',
        )
      })
      .finally(() => setLoading(false))
  }, [])

  const filteredEntries = useMemo(
    () => filterEntries(entries, filters),
    [entries, filters],
  )

  return (
    <main className="page timeline-page">
      <header className="page-header">
        <span className="eyebrow">Your Timeline</span>
        <div className="page-header-row">
          <div>
            <h1>A calm retrospective of your journey.</h1>
            <p>Every thought, an anchor in time.</p>
          </div>
          <Link className="primary-button" to="/entries/new">
            Write now
          </Link>
        </div>
      </header>

      <section className="filter-bar" aria-label="Entry filters">
        <label>
          <Search size={16} />
          <input
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                search: event.target.value,
              }))
            }
            placeholder="Search reflections"
            type="search"
            value={filters.search}
          />
        </label>
        <label>
          <CalendarDays size={16} />
          <input
            onChange={(event) =>
              setFilters((current) => ({ ...current, date: event.target.value }))
            }
            type="date"
            value={filters.date}
          />
        </label>
        <label>
          <Smile size={16} />
          <select
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                mood: event.target.value as EntryFilters['mood'],
              }))
            }
            value={filters.mood}
          >
            <option value="all">All moods</option>
            {moodOptions.map((mood) => (
              <option key={mood.value} value={mood.value}>
                {mood.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <Tag size={16} />
          <input
            onChange={(event) =>
              setFilters((current) => ({ ...current, tag: event.target.value }))
            }
            placeholder="Filter tag"
            value={filters.tag}
          />
        </label>
      </section>

      {error ? <div className="notice error">{error}</div> : null}
      {loading ? <div className="quiet-line">Loading reflections...</div> : null}
      {!loading && entries.length === 0 ? <EmptyState /> : null}
      {!loading && entries.length > 0 && filteredEntries.length === 0 ? (
        <div className="quiet-line">No reflections match this filter.</div>
      ) : null}

      <section className="entry-list">
        {filteredEntries.map((entry) => (
          <EntryCard key={entry.id} entry={entry} />
        ))}
      </section>
    </main>
  )
}
