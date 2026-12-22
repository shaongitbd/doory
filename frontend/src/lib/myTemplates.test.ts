import { beforeEach, describe, expect, it } from 'vitest'
import { createBlankDocument } from './document'
import { cloneDocument, myTemplatesKey, myTemplatesOwner, readMyTemplates, removeMyTemplate, saveMyTemplate } from './myTemplates'
import { safeSetItem } from './storage'

describe('personal templates', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('starts empty and reads corrupted storage as empty', () => {
    expect(readMyTemplates('user:1')).toEqual([])
    safeSetItem(myTemplatesKey('user:1'), 'not json')
    expect(readMyTemplates('user:1')).toEqual([])
    safeSetItem(myTemplatesKey('user:1'), JSON.stringify([{ id: 1 }]))
    expect(readMyTemplates('user:1')).toEqual([])
  })

  it('saves a template for one owner only', () => {
    const result = saveMyTemplate('user:1', { title: 'Post', document: createBlankDocument(1080, 1080) })
    expect(result.ok).toBe(true)
    const mine = readMyTemplates('user:1')
    expect(mine).toHaveLength(1)
    expect(mine[0].title).toBe('Post')
    expect(readMyTemplates('user:2')).toEqual([])
  })

  it('removes a template', () => {
    const saved = saveMyTemplate('user:1', { title: 'Post', document: createBlankDocument(100, 100) })
    if (!saved.ok) throw new Error('expected the template to be saved')
    removeMyTemplate('user:1', saved.template.id)
    expect(readMyTemplates('user:1')).toEqual([])
  })

  it('clones a document with fresh page and object ids', () => {
    const document = createBlankDocument(100, 100)
    document.pages[0].objects.push({ id: 'object-1', type: 'rect' }, { id: 'group-1', type: 'group', objects: [{ id: 'child-1', type: 'rect' }] })
    const copy = cloneDocument(document)
    expect(copy.pages[0].id).not.toBe(document.pages[0].id)
    expect(copy.pages[0].objects[0].id).not.toBe('object-1')
    const group = copy.pages[0].objects[1] as unknown as { objects: Array<{ id: string }> }
    expect(group.objects[0].id).not.toBe('child-1')
    // The original is untouched.
    expect(document.pages[0].objects[0].id).toBe('object-1')
  })

  it('keeps a blurred background with its clip and a sound with its page', () => {
    const document = createBlankDocument(100, 100)
    document.pages[0].objects.push({ id: 'clip', type: 'image' }, { id: 'backdrop', type: 'image', videoBackdropOf: 'clip' }, { id: 'stray', type: 'image', videoBackdropOf: 'elsewhere' })
    const track = { kind: 'music' as const, name: 'Song', src: '/media/a.ogg', startMs: 0, trimStartMs: 0, trimEndMs: 1000, volume: 1, fadeInMs: 0, fadeOutMs: 0, loop: false, muted: false }
    document.audioTracks = [
      { ...track, id: 'one', scope: { type: 'page', pageId: document.pages[0].id } },
      { ...track, id: 'two', scope: { type: 'design' } },
    ]
    const copy = cloneDocument(document)
    const [clip, backdrop, stray] = copy.pages[0].objects
    expect(backdrop.videoBackdropOf).toBe(clip.id)
    expect(stray).not.toHaveProperty('videoBackdropOf')
    expect(copy.audioTracks?.map((t) => t.scope)).toEqual([{ type: 'page', pageId: copy.pages[0].id }, { type: 'design' }])
  })

  it('names the storage owner per account, with a guest fallback', () => {
    expect(myTemplatesOwner('abc')).toBe('user:abc')
    expect(myTemplatesOwner(null)).toBe('guest')
  })
})
