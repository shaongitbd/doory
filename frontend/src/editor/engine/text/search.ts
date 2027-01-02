import { util } from 'fabric'
import type { DocObject, DoryDocument } from '@/types/document'

export interface TextSearchOptions {
  /** Omit to search every page. */
  pageId?: string
  matchCase?: boolean
}

export interface TextMatch {
  pageId: string
  /** Ids from the outermost group down to the text object. */
  objectPath: readonly string[]
  /** UTF-16 offsets in `source`, with an exclusive end. */
  start: number
  end: number
  text: string
  /** The text as it was searched, used to reject stale replacements. */
  source: string
  replaceable: boolean
}

export type TextEditLocks = ReadonlyMap<string, ReadonlySet<string>>

export function canReplaceTextMatch(match: TextMatch, readOnly: boolean, locks: TextEditLocks): boolean {
  return !readOnly && match.replaceable && !match.objectPath.some((id) => locks.get(match.pageId)?.has(id))
}

export function isSearchableText(object: DocObject): object is DocObject & { text: string } {
  return ['text', 'itext', 'textbox'].includes(object.type.toLowerCase().replace(/-/g, '')) && typeof object.text === 'string'
}

/** Use the same character boundaries as Fabric's per-character styles, retaining CRLF offsets. */
export function textCharacters(text: string): string[] {
  return text.split(/(\r?\n)/).flatMap((part) => part === '\n' || part === '\r\n' ? [part] : util.string.graphemeSplit(part))
}

export function isLineBreak(char: string): boolean {
  return char === '\n' || char === '\r\n'
}

/** Literal, non-overlapping matches in page and object order. Locked or hidden text remains searchable. */
export function searchText(doc: DoryDocument, query: string, options: TextSearchOptions = {}): TextMatch[] {
  if (!query) return []
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(escaped, options.matchCase ? 'gu' : 'giu')
  const results: TextMatch[] = []
  for (const page of doc.pages) {
    if (options.pageId !== undefined && options.pageId !== page.id) continue
    const visit = (objects: readonly DocObject[], path: readonly string[], editable: boolean) => {
      for (const object of objects) {
        const objectPath = [...path, object.id]
        const replaceable = editable && !object.locked && object.visible !== false
        if (isSearchableText(object)) {
          const boundaries = new Set([0])
          let offset = 0
          for (const char of textCharacters(object.text)) boundaries.add(offset += char.length)
          for (const match of object.text.matchAll(pattern)) {
            const start = match.index
            const end = start + match[0].length
            if (boundaries.has(start) && boundaries.has(end)) {
              results.push({ pageId: page.id, objectPath, start, end, text: match[0], source: object.text, replaceable })
            }
          }
        } else if (object.type.toLowerCase() === 'group' && Array.isArray(object.objects)) {
          visit(object.objects as DocObject[], objectPath, replaceable)
        }
      }
    }
    visit(page.objects, [], true)
  }
  return results
}
