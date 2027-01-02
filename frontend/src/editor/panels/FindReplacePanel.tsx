import { ChevronDown, ChevronUp } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useDocument, useEditor, useEditorState, usePortalRoot } from '../context'
import type { FindTextOptions } from '../engine/api/textSearch'
import { canReplaceTextMatch, searchText, textCharacters, type TextMatch } from '../engine/text/search'
import { t } from '../strings'
import { Button, IconButton } from '../ui/Button'
import styles from './FindReplacePanel.module.css'

const sameObject = (a: TextMatch, b: TextMatch) => a.pageId === b.pageId && JSON.stringify(a.objectPath) === JSON.stringify(b.objectPath)

export function FindReplacePanel() {
  const editor = useEditor()
  const portal = usePortalRoot()
  const doc = useDocument()
  const readOnly = useEditorState((s) => s.readOnly)
  const locks = useEditorState((s) => s.textEditLocks)
  const pageId = useEditorState((s) => s.activePageId)
  const focusRequest = useEditorState((s) => s.ui.findRequest)
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [scope, setScope] = useState<'all' | 'page'>('all')
  const [matchCase, setMatchCase] = useState(false)
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const request = useRef(0)
  const scopedPage = scope === 'page' ? pageId : undefined
  const options = useMemo<FindTextOptions>(() => ({ scope, pageId: scopedPage, matchCase }), [scope, scopedPage, matchCase])
  const matches = useMemo(() => searchText(doc, query, { pageId: scopedPage, matchCase }).map((match) =>
    canReplaceTextMatch(match, readOnly, locks) ? match : { ...match, replaceable: false }), [doc, query, scopedPage, matchCase, readOnly, locks])
  const position = Math.min(index, Math.max(0, matches.length - 1))
  const active = matches[position]
  const available = matches.filter((m) => m.replaceable).length
  const before = active ? textCharacters(active.source.slice(0, active.start)).slice(-35).join('') : ''
  const after = active ? textCharacters(active.source.slice(active.end)).slice(0, 35).join('') : ''

  useEffect(() => {
    input.current?.focus({ preventScroll: true })
    input.current?.select()
  }, [focusRequest])

  useEffect(() => {
    editor.textSearch.highlight(active ?? null)
    return () => editor.textSearch.highlight(null)
  }, [editor, active])

  useEffect(() => {
    const first = editor.textSearch.find(query, options)[0]
    if (first) editor.textSearch.reveal(first)
  }, [editor, query, options])

  useEffect(() => () => {
    request.current++
    if (document.activeElement === document.body) {
      portal?.querySelector<HTMLElement>('[data-testid="ed-menu-edit"], [data-testid="ed-more"], [data-testid="ed-menu-view"]')?.focus({ preventScroll: true })
    }
  }, [portal])

  function reset() {
    request.current++
    setIndex(0)
    setNotice('')
  }

  function step(delta: number) {
    if (!matches.length) return
    const next = (position + delta + matches.length) % matches.length
    setIndex(next)
    editor.textSearch.reveal(matches[next])
  }

  async function replace(all: boolean) {
    if (busy || !query || readOnly || (!all && !active?.replaceable)) return
    const token = ++request.current
    setBusy(true)
    setNotice('')
    try {
      const count = all ? await editor.textSearch.replaceAll(query, replacement, options) : await editor.textSearch.replace(active, replacement)
      if (token !== request.current) return
      setNotice(count ? `${t.findReplace.replaced} ${count}` : t.findReplace.noChange)
      const after = editor.textSearch.find(query, options)
      if (!all && count && active) {
        const next = after.findIndex((m, i) => i >= position && (!sameObject(active, m) || m.start >= active.start + replacement.length))
        setIndex(next < 0 ? 0 : next)
        if (after[next < 0 ? 0 : next]) editor.textSearch.reveal(after[next < 0 ? 0 : next])
      }
    } catch {
      if (token === request.current) setNotice(t.findReplace.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={styles.panel} data-testid="find-replace-panel" aria-label={t.findReplace.title} aria-busy={busy}>
      <label className={styles.field}>
        <span>{t.findReplace.find}</span>
        <input ref={input} type="text" value={query} autoComplete="off" spellCheck={false}
          onChange={(e) => { reset(); setQuery(e.target.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1) } }} />
      </label>
      <label className={styles.field}>
        <span>{t.findReplace.scope}</span>
        <select value={scope} onChange={(e) => { reset(); setScope(e.target.value as 'all' | 'page') }}>
          <option value="all">{t.findReplace.allPages}</option>
          <option value="page">{t.findReplace.currentPage}</option>
        </select>
      </label>
      <label className={styles.check}><input type="checkbox" checked={matchCase} onChange={(e) => { reset(); setMatchCase(e.target.checked) }} />{t.findReplace.matchCase}</label>
      <div className={styles.navigation}>
        <span role="status" aria-label={t.findReplace.matches}>{query ? matches.length ? `${position + 1} / ${matches.length}` : t.findReplace.noMatches : t.findReplace.enterQuery}</span>
        <div>
          <IconButton label={t.findReplace.previous} disabled={!matches.length || busy} onClick={() => step(-1)}><ChevronUp size={16} /></IconButton>
          <IconButton label={t.findReplace.next} disabled={!matches.length || busy} onClick={() => step(1)}><ChevronDown size={16} /></IconButton>
        </div>
      </div>
      {active ? <div className={styles.result} data-testid="find-replace-result">
        <small>{t.findReplace.page} {doc.pages.findIndex((p) => p.id === active.pageId) + 1}</small>
        <p>{before}<mark>{active.text}</mark>{after}</p>
      </div> : null}
      <label className={styles.field}>
        <span>{t.findReplace.replaceWith}</span>
        <input type="text" value={replacement} autoComplete="off" spellCheck={false} disabled={readOnly || busy}
          onChange={(e) => { request.current++; setNotice(''); setReplacement(e.target.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void replace(e.ctrlKey || e.metaKey) } }} />
      </label>
      <div className={styles.actions}>
        <Button disabled={busy || readOnly || !active?.replaceable} onClick={() => void replace(false)}>{t.findReplace.replace}</Button>
        <Button variant="primary" disabled={busy || readOnly || !available} onClick={() => void replace(true)}>{t.findReplace.replaceAll}</Button>
      </div>
      {readOnly ? <p className={styles.hint}>{t.findReplace.readOnly}</p> : available < matches.length ? <p className={styles.hint}>{t.findReplace.blocked}</p> : null}
      <p className={styles.hint} role="status" aria-live="polite">{notice}</p>
    </section>
  )
}
