import { util } from 'fabric'
import type { DocObject, DoryDocument } from '@/types/document'
import { isLineBreak, isSearchableText, textCharacters, type TextMatch } from './search'

type Styles = Parameters<typeof util.stylesFromArray>[0]

/** Rebuild styles in Fabric's line/character coordinates, then store its compact range format. */
function replaceObject(object: DocObject & { text: string }, matches: readonly TextMatch[], replacement: string): DocObject {
  const chars = textCharacters(object.text)
  const styles = util.stylesFromArray((object.styles ?? {}) as Styles, object.text)
  let line = 0, column = 0, offset = 0
  const tokens = chars.map((char) => {
    const token = { char, start: offset, style: styles[line]?.[column] ?? {} }
    offset += char.length
    if (isLineBreak(char)) { line++; column = 0 }
    else column++
    return token
  })
  const boundaries = new Map(tokens.map((token, i) => [token.start, i]))
  boundaries.set(object.text.length, tokens.length)
  const sorted = [...matches].sort((a, b) => a.start - b.start)
  const out: typeof tokens = []
  let cursor = 0
  for (const match of sorted) {
    const start = boundaries.get(match.start)
    const end = boundaries.get(match.end)
    if (start === undefined || end === undefined || start < cursor || end <= start) continue
    for (const token of tokens.slice(cursor, start)) out.push(token)
    const style = tokens[start].style
    for (const char of textCharacters(replacement)) out.push({ char, start: 0, style })
    cursor = end
  }
  for (const token of tokens.slice(cursor)) out.push(token)
  const text = out.map((token) => token.char).join('')
  if (text === object.text) return object
  const nextStyles: ReturnType<typeof util.stylesFromArray> = {}
  line = 0
  column = 0
  let tokenIndex = 0
  let tokenEnd = out[0]?.char.length ?? 0
  offset = 0
  // Inserting a combining mark can join the preceding character into one grapheme.
  for (const char of textCharacters(text)) {
    while (offset >= tokenEnd && tokenIndex + 1 < out.length) tokenEnd += out[++tokenIndex].char.length
    const style = out[tokenIndex].style
    offset += char.length
    if (isLineBreak(char)) { line++; column = 0 }
    else {
      if (Object.keys(style).length) (nextStyles[line] ??= {})[column] = { ...style }
      column++
    }
  }
  // An earlier case transform must never restore text that has since been replaced.
  const next: DocObject = { ...object, text, styles: util.stylesToArray(nextStyles, text.replace(/\r\n/g, '\n')), textCase: 'none' }
  delete next.caseSource
  return next
}

export interface TextReplacement {
  document: DoryDocument
  count: number
}

/** Apply validated ranges immutably. A changed source invalidates all its old ranges. */
export function replaceText(doc: DoryDocument, matches: readonly TextMatch[], replacement: string): TextReplacement {
  const byPath = new Map<string, TextMatch[]>()
  for (const match of matches) {
    if (!match.replaceable) continue
    const key = JSON.stringify([match.pageId, ...match.objectPath])
    const group = byPath.get(key) ?? []
    group.push(match)
    byPath.set(key, group)
  }
  let count = 0
  const pages = doc.pages.map((page) => {
    const visit = (objects: DocObject[], path: readonly string[], editable: boolean): DocObject[] => {
      let changed = false
      const next = objects.map((object) => {
        if (!editable || object.locked || object.visible === false) return object
        const objectPath = [...path, object.id]
        let updated = object
        if (isSearchableText(object)) {
          const candidates = byPath.get(JSON.stringify([page.id, ...objectPath])) ?? []
          const boundaries = new Set([0])
          let offset = 0
          for (const char of textCharacters(object.text)) boundaries.add(offset += char.length)
          let previousEnd = 0
          const valid = candidates.filter((m) => m.source === object.text && m.end > m.start && m.text === object.text.slice(m.start, m.end)
            && boundaries.has(m.start) && boundaries.has(m.end)).sort((a, b) => a.start - b.start).filter((m) => {
              if (m.start < previousEnd) return false
              previousEnd = m.end
              return m.text !== replacement
            })
          if (valid.length) {
            updated = replaceObject(object, valid, replacement)
            if (updated !== object) count += valid.length
          }
        } else if (object.type.toLowerCase() === 'group' && Array.isArray(object.objects)) {
          const children = visit(object.objects as DocObject[], objectPath, true)
          if (children !== object.objects) updated = { ...object, objects: children }
        }
        if (updated !== object) changed = true
        return updated
      })
      return changed ? next : objects
    }
    const objects = visit(page.objects, [], true)
    return objects === page.objects ? page : { ...page, objects }
  })
  return { document: count ? { ...doc, pages } : doc, count }
}
