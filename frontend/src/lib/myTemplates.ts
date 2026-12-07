import type { DocObject, DoryDocument } from '@/types/document'
import { newId } from './document'
import { safeGetItem, safeSetItem } from './storage'

/** Personal templates live in this browser only, kept apart per account (or per guest). */
const KEY_PREFIX = 'doory:my-templates:v1'

/** localStorage holds roughly 5 MB per origin; leave room for the rest of the site's keys. */
const MAX_BYTES = 4_000_000

export interface MyTemplate {
  id: string
  title: string
  document: DoryDocument
  createdAt: number
}

export type SaveMyTemplateResult =
  | { ok: true; template: MyTemplate }
  | { ok: false; reason: 'invalid' | 'too-large' | 'storage' }

export function myTemplatesOwner(userId: string | null | undefined): string {
  return userId ? `user:${userId}` : 'guest'
}

/* The signed-in account, kept here so code outside the auth tree (the editor) can find its templates. */
let currentUserId: string | null = null

export function setMyTemplatesUser(userId: string | null): void {
  currentUserId = userId
}

export function currentMyTemplatesOwner(): string {
  return myTemplatesOwner(currentUserId)
}

export function myTemplatesKey(owner: string): string {
  return `${KEY_PREFIX}:${owner}`
}

/** The stored list for an owner; a corrupted or missing value reads as "no templates". */
export function readMyTemplates(owner: string): MyTemplate[] {
  return parseMyTemplates(safeGetItem(myTemplatesKey(owner)))
}

/** Parses a raw localStorage value; exported so the hook can memoise on the raw string. */
export function parseMyTemplates(raw: string | null): MyTemplate[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isMyTemplate) : []
  } catch {
    return []
  }
}

export function saveMyTemplate(owner: string, input: { title: string; document: DoryDocument }): SaveMyTemplateResult {
  if (!isDocument(input.document)) return { ok: false, reason: 'invalid' }
  const template: MyTemplate = {
    id: newId(),
    title: input.title.trim() || 'Untitled template',
    document: cloneDocument(input.document),
    createdAt: Date.now(),
  }
  const json = JSON.stringify([template, ...readMyTemplates(owner)])
  if (json.length > MAX_BYTES) return { ok: false, reason: 'too-large' }
  if (!safeSetItem(myTemplatesKey(owner), json)) return { ok: false, reason: 'storage' }
  notifyMyTemplates()
  return { ok: true, template }
}

export function removeMyTemplate(owner: string, id: string): boolean {
  const next = readMyTemplates(owner).filter((template) => template.id !== id)
  if (!safeSetItem(myTemplatesKey(owner), JSON.stringify(next))) return false
  notifyMyTemplates()
  return true
}

const listeners = new Set<() => void>()

export function subscribeMyTemplates(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notifyMyTemplates(): void {
  for (const listener of listeners) listener()
}

if (typeof window !== 'undefined') {
  // Another tab saved or removed a template: refresh this one too.
  window.addEventListener('storage', (event) => {
    if (event.key?.startsWith(KEY_PREFIX)) notifyMyTemplates()
  })
}

/**
 * Deep copy of a document with fresh page and object ids, so two designs made from the same template never share ids.
 * `idb://` image references are kept as they are: they belong to this browser, which is where personal templates live.
 */
export function cloneDocument(document: DoryDocument): DoryDocument {
  const copy = JSON.parse(JSON.stringify(document)) as DoryDocument
  copy.pages = copy.pages.map((page) => ({
    ...page,
    id: newId(),
    objects: (page.objects ?? []).map((object) => reidentifyObject(object)),
  }))
  if (copy.audioTracks) copy.audioTracks = copy.audioTracks.map((track) => ({ ...track, id: newId() }))
  return copy
}

function reidentifyObject(object: DocObject): DocObject {
  const next: DocObject = { ...object, id: newId() }
  const children = (object as { objects?: unknown }).objects
  if (Array.isArray(children)) {
    ;(next as { objects?: DocObject[] }).objects = children.map((child) => reidentifyObject(child as DocObject))
  }
  return next
}

function isMyTemplate(value: unknown): value is MyTemplate {
  if (!value || typeof value !== 'object') return false
  const template = value as Record<string, unknown>
  return typeof template.id === 'string' && typeof template.title === 'string' && typeof template.createdAt === 'number' && isDocument(template.document)
}

function isDocument(value: unknown): value is DoryDocument {
  if (!value || typeof value !== 'object') return false
  const document = value as Record<string, unknown>
  return typeof document.width === 'number' && typeof document.height === 'number' && Array.isArray(document.pages) && document.pages.length > 0
}
