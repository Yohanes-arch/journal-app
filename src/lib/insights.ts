import type { Entry } from '../types'
import { moodOptions } from '../types'

export type TrendPoint = {
  label: string
  entries: number
  moodLevel: number
}

const moodScores = {
  heavy: 1,
  anxious: 2,
  reflective: 3,
  serene: 4,
  grateful: 5,
  joyful: 5,
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10)
}

function addDays(date: Date, days: number) {
  const copy = new Date(date)
  copy.setDate(copy.getDate() + days)
  return copy
}

export function currentStreak(entries: Entry[]) {
  const dates = new Set(entries.map((entry) => entry.entry_date))
  let cursor = new Date()
  let count = 0

  while (dates.has(dateKey(cursor))) {
    count += 1
    cursor = addDays(cursor, -1)
  }

  return count
}

export function primaryMood(entries: Entry[]) {
  if (!entries.length) {
    return 'None yet'
  }

  const counts = new Map<string, number>()
  for (const entry of entries) {
    counts.set(entry.mood, (counts.get(entry.mood) ?? 0) + 1)
  }

  const [mood] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
  return moodOptions.find((option) => option.value === mood)?.label ?? mood
}

export function trendData(entries: Entry[]) {
  const today = new Date()

  return Array.from({ length: 4 }, (_, index) => {
    const start = addDays(today, -27 + index * 7)
    const end = addDays(start, 6)
    const inRange = entries.filter((entry) => {
      const entryDate = new Date(`${entry.entry_date}T00:00:00`)
      return entryDate >= start && entryDate <= end
    })
    const totalMood = inRange.reduce(
      (sum, entry) => sum + moodScores[entry.mood],
      0,
    )

    return {
      label: `Week ${index + 1}`,
      entries: inRange.length,
      moodLevel: inRange.length ? Number((totalMood / inRange.length).toFixed(1)) : 0,
    }
  })
}

export function memoryLane(entries: Entry[]) {
  if (!entries.length) {
    return null
  }

  const today = new Date()
  const monthDay = dateKey(today).slice(5)
  const sameDay = entries.find(
    (entry) =>
      entry.entry_date.slice(5) === monthDay &&
      entry.entry_date.slice(0, 4) !== String(today.getFullYear()),
  )

  return sameDay ?? entries[entries.length - 1]
}
