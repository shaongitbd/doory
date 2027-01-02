import type { EditorEngine } from '../editor'
import { searchText, type TextMatch } from '../text/search'
import { replaceText } from '../text/replace'
import { t } from '../../strings'
import type { DocObject } from '@/types/document'

export interface FindTextOptions {
  /** Defaults to the whole design. A page scope defaults to the active page. */
  scope?: 'page' | 'all'
  pageId?: string
  matchCase?: boolean
}

/** Search is read-only. Mutations revalidate text and permissions against the current document. */
export class TextSearchApi {
  private highlighted: TextMatch | null = null

  constructor(private readonly engine: EditorEngine) {}

  highlightFor(pageId: string): TextMatch | null {
    return this.highlighted?.pageId === pageId ? this.highlighted : null
  }

  highlight(match: TextMatch | null): void {
    this.highlighted = match
    for (const view of this.engine.allViews()) view.setSearchHighlight(this.highlightFor(view.pageId))
  }

  /** Navigate without selecting the layer or entering text editing, so search keeps keyboard focus. */
  reveal(match: TextMatch): boolean {
    let objects = this.engine.getPage(match.pageId)?.objects ?? []
    let target: DocObject | undefined
    for (const id of match.objectPath) {
      target = objects.find((o) => o.id === id)
      if (!target || target.visible === false) return false
      objects = Array.isArray(target.objects) ? target.objects as DocObject[] : []
    }
    if (!target || target.text !== match.source) return false
    this.engine.setActivePage(match.pageId)
    this.engine.view.scrollToPage(match.pageId, 'instant')
    this.highlight(match)
    return true
  }

  private canReplace(match: TextMatch): boolean {
    return !this.engine.readOnly && match.replaceable
      && !match.objectPath.some((id) => this.engine.isTextEditLocked(match.pageId, id))
  }

  find(query: string, options: FindTextOptions = {}): TextMatch[] {
    const matches = searchText(this.engine.state.doc, query, {
      matchCase: options.matchCase,
      pageId: options.scope === 'page' ? options.pageId ?? this.engine.state.activePageId : undefined,
    })
    return matches.map((match) => this.canReplace(match) ? match : { ...match, replaceable: false })
  }

  private async settle(): Promise<void> {
    this.engine.stopEditingText()
    await Promise.all(this.engine.allViews().map((view) => view.settled()))
  }

  private async apply(matches: readonly TextMatch[], replacement: string, label: string): Promise<number> {
    if (this.engine.readOnly) return 0
    const { document, count } = replaceText(this.engine.state.doc, matches.filter((m) => this.canReplace(m)), replacement)
    if (!count) return 0
    this.engine.sealHistory()
    this.engine.applyDocument(document, { label, selection: this.engine.state.selection.ids })
    this.engine.sealHistory()
    await Promise.all(this.engine.allViews().map((view) => view.settled()))
    return count
  }

  async replace(match: TextMatch, replacement: string): Promise<number> {
    if (!this.canReplace(match)) return 0
    await this.settle()
    return this.apply([match], replacement, t.history.replaceText)
  }

  async replaceAll(query: string, replacement: string, options: FindTextOptions = {}): Promise<number> {
    if (this.engine.readOnly || !query) return 0
    const scope = options.scope === 'page' ? { ...options, pageId: options.pageId ?? this.engine.state.activePageId } : options
    await this.settle()
    return this.apply(this.find(query, scope), replacement, t.history.replaceAllText)
  }
}
