import type { JSONContent } from '@tiptap/core'
import type { Mood } from '../types'

export type EntryTemplate = {
  id: string
  label: string
  mood: Mood
  tags: string[]
  content: JSONContent
}

function text(textValue: string): JSONContent {
  return { type: 'text', text: textValue }
}

function paragraph(textValue = ''): JSONContent {
  return {
    type: 'paragraph',
    content: textValue ? [text(textValue)] : undefined,
  }
}

function heading(textValue: string): JSONContent {
  return {
    type: 'heading',
    attrs: { level: 2 },
    content: [text(textValue)],
  }
}

function bulletList(items: string[]): JSONContent {
  return {
    type: 'bulletList',
    content: items.map((item) => ({
      type: 'listItem',
      content: [paragraph(item)],
    })),
  }
}

function doc(content: JSONContent[]): JSONContent {
  return { type: 'doc', content }
}

export const entryTemplates: EntryTemplate[] = [
  {
    id: 'free-write',
    label: 'Free Write',
    mood: 'reflective',
    tags: [],
    content: doc([paragraph()]),
  },
  {
    id: 'morning-check-in',
    label: 'Morning Check-in',
    mood: 'serene',
    tags: ['morning', 'intention'],
    content: doc([
      heading('Morning check-in'),
      paragraph('Today I want to move with...'),
      bulletList([
        'Energy:',
        'One thing that needs care:',
        'One intention for the day:',
      ]),
      paragraph('A small win I can make possible today is...'),
    ]),
  },
  {
    id: 'evening-reflection',
    label: 'Evening Reflection',
    mood: 'grateful',
    tags: ['evening', 'reflection'],
    content: doc([
      heading('Evening reflection'),
      paragraph('What stayed with me today was...'),
      bulletList([
        'A moment I want to remember:',
        'Something I learned:',
        'Something I can release:',
      ]),
      paragraph('Tomorrow, I want to be gentle with...'),
    ]),
  },
  {
    id: 'gratitude',
    label: 'Gratitude',
    mood: 'grateful',
    tags: ['gratitude'],
    content: doc([
      heading('Gratitude'),
      paragraph('Three things I appreciate right now:'),
      bulletList(['', '', '']),
      paragraph('The quiet reason this matters is...'),
    ]),
  },
  {
    id: 'stress-unpack',
    label: 'Stress Unpack',
    mood: 'anxious',
    tags: ['stress', 'care'],
    content: doc([
      heading('Stress unpack'),
      paragraph('The pressure I am carrying is...'),
      bulletList([
        'What is inside my control:',
        'What is outside my control:',
        'The next kind step:',
      ]),
      paragraph('What I need most right now is...'),
    ]),
  },
]
