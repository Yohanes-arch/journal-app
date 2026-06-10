import { PenLine } from 'lucide-react'
import { Link } from 'react-router-dom'

export function EmptyState() {
  return (
    <section className="empty-state">
      <PenLine size={28} />
      <h2>Begin with a few honest words.</h2>
      <p>
        Your timeline is still quiet. Start one reflection and Reflect will
        become useful immediately.
      </p>
      <Link className="primary-button" to="/entries/new">
        Write now
      </Link>
    </section>
  )
}
