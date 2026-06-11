import { Calendar, Heart, Tag } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Entry } from '../types'
import { moodOptions } from '../types'

function preview(markdown: string) {
  return markdown
    .replaceAll('#', '')
    .replaceAll('*', '')
    .replaceAll('>', '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220)
}

export function EntryCard({ entry }: { entry: Entry }) {
  const mood = moodOptions.find((option) => option.value === entry.mood)
  const bodyPreview = entry.body_text ?? entry.body_markdown

  return (
    <Link to={`/entries/${entry.id}`} className="entry-card">
      <div className="entry-card-meta">
        <span>
          <Calendar size={14} />
          {new Date(`${entry.entry_date}T00:00:00`).toLocaleDateString(
            undefined,
            {
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            },
          )}
        </span>
        <span className="mood-pill">{mood?.label ?? entry.mood}</span>
        {entry.is_favorite ? (
          <span aria-label="Favorite">
            <Heart size={14} fill="currentColor" />
          </span>
        ) : null}
      </div>
      <h2>{entry.title || 'Untitled reflection'}</h2>
      <p>{preview(bodyPreview) || 'No body yet.'}</p>
      {entry.tags.length ? (
        <div className="tag-row">
          <Tag size={14} />
          {entry.tags.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      ) : null}
    </Link>
  )
}
