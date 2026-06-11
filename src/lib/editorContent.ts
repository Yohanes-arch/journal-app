import type { JSONContent } from '@tiptap/core'
import TurndownService from 'turndown'

const turndown = new TurndownService({
  bulletListMarker: '-',
  headingStyle: 'atx',
})

export const emptyRichContent: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function isRichContent(value: unknown): value is JSONContent {
  return isRecord(value) && typeof value.type === 'string'
}

function textContent(text: string): JSONContent[] | undefined {
  return text ? [{ type: 'text', text }] : undefined
}

function paragraph(text: string): JSONContent {
  return {
    type: 'paragraph',
    content: textContent(text),
  }
}

export function markdownToStarterContent(markdown: string): JSONContent {
  const trimmed = markdown.trim()

  if (!trimmed) {
    return emptyRichContent
  }

  const blocks = trimmed.split(/\n{2,}/)
  const content = blocks.map((block) => {
    const cleanBlock = block.trim()
    const heading = cleanBlock.match(/^(#{1,3})\s+(.+)$/)

    if (heading) {
      return {
        type: 'heading',
        attrs: { level: heading[1].length },
        content: textContent(heading[2]),
      }
    }

    if (/^---+$/.test(cleanBlock)) {
      return { type: 'horizontalRule' }
    }

    if (cleanBlock.startsWith('> ')) {
      return {
        type: 'blockquote',
        content: [paragraph(cleanBlock.replace(/^>\s?/gm, '').trim())],
      }
    }

    const listItems = cleanBlock
      .split('\n')
      .map((line) => line.match(/^[-*]\s+(.+)$/)?.[1])

    if (listItems.every(Boolean)) {
      return {
        type: 'bulletList',
        content: listItems.map((item) => ({
          type: 'listItem',
          content: [paragraph(item ?? '')],
        })),
      }
    }

    return paragraph(cleanBlock.replace(/\n/g, ' '))
  })

  return {
    type: 'doc',
    content,
  }
}

export function markdownFromHtml(html: string) {
  return turndown.turndown(html).trim()
}

export function plainTextFromJson(content: JSONContent): string {
  if (content.type === 'text') {
    return content.text ?? ''
  }

  if (content.type === 'image') {
    return content.attrs?.alt ? `[Image: ${content.attrs.alt}]` : '[Image]'
  }

  return (content.content ?? [])
    .map(plainTextFromJson)
    .filter(Boolean)
    .join(content.type === 'doc' ? '\n\n' : ' ')
    .replace(/\s+\n/g, '\n')
    .trim()
}

export function normalizeRichContent(
  content: unknown,
  fallbackMarkdown = '',
): JSONContent {
  if (!isRichContent(content)) {
    return markdownToStarterContent(fallbackMarkdown)
  }

  if (content.type === 'doc') {
    const childContent = Array.isArray(content.content)
      ? content.content
          .map((child) => normalizeRichNode(child))
          .filter((child): child is JSONContent => Boolean(child))
      : []

    return {
      ...content,
      content: childContent.length ? childContent : emptyRichContent.content,
    }
  }

  const normalizedNode = normalizeRichNode(content)

  return normalizedNode
    ? {
        type: 'doc',
        content: [normalizedNode],
      }
    : markdownToStarterContent(fallbackMarkdown)
}

function normalizeRichNode(node: unknown): JSONContent | null {
  if (!isRichContent(node)) {
    return null
  }

  const content = Array.isArray(node.content)
    ? node.content
        .map((child) => normalizeRichNode(child))
        .filter((child): child is JSONContent => Boolean(child))
    : undefined
  const attrs = isRecord(node.attrs) ? node.attrs : undefined

  if (node.type === 'text') {
    return typeof node.text === 'string' ? { ...node, text: node.text } : null
  }

  return {
    ...node,
    attrs,
    content,
  }
}

function getImageStoragePath(content: JSONContent) {
  const attrs = content.attrs ?? {}
  const storagePath = attrs.storagePath ?? attrs['data-storage-path']

  return typeof storagePath === 'string' && storagePath ? storagePath : null
}

export function storagePathsFromJson(content: JSONContent): string[] {
  const ownPath = content.type === 'image' ? getImageStoragePath(content) : null
  const childPaths = (content.content ?? []).flatMap(storagePathsFromJson)

  return ownPath ? [ownPath, ...childPaths] : childPaths
}

export function prepareJsonForStorage(content: JSONContent): JSONContent {
  const storagePath = content.type === 'image' ? getImageStoragePath(content) : null
  const attrs = storagePath
    ? {
        ...(content.attrs ?? {}),
        src: storagePath,
        storagePath,
      }
    : content.attrs

  return {
    ...content,
    attrs,
    content: content.content?.map(prepareJsonForStorage),
  }
}

export async function withSignedImageUrls(
  content: JSONContent,
  createSignedUrl: (path: string) => Promise<string>,
): Promise<JSONContent> {
  const storagePath = content.type === 'image' ? getImageStoragePath(content) : null
  const childContent = content.content
    ? await Promise.all(
        content.content.map((child) => withSignedImageUrls(child, createSignedUrl)),
      )
    : undefined

  if (!storagePath) {
    return {
      ...content,
      content: childContent,
    }
  }

  return {
    ...content,
    attrs: {
      ...(content.attrs ?? {}),
      src: await createSignedUrl(storagePath),
      storagePath,
    },
    content: childContent,
  }
}
