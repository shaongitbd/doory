import { afterEach, describe, expect, it } from 'vitest'
import { createBlankDocument } from '@/lib/document'
import type { DocObject } from '@/types/document'
import { createMemoryAdapter } from '../dev/memoryAdapter'
import { EditorEngine } from '../engine/editor'
import { selectionTemplate } from './templateOps'

const engines: EditorEngine[] = []

/** An editor showing `objects`, with the objects named by `ids` selected the way a user selects them. */
async function select(objects: DocObject[], ids: string[]) {
  const document_ = createBlankDocument(800, 600)
  document_.pages[0].objects = objects
  const engine = new EditorEngine({ adapter: createMemoryAdapter().adapter, document: document_, meta: { id: 's', title: 'Seed', mode: 'guest' }, ephemeral: true })
  engines.push(engine)
  const pageId = document_.pages[0].id
  engine.mountPage(pageId, document.body.appendChild(document.createElement('div')))
  const view = await engine.whenView(pageId)
  view.setLayout(1, { x: 0, y: 0, width: 800, height: 600 })
  engine.select(ids)
  const selected = engine.getPage(pageId)!.objects.filter((o) => ids.includes(o.id))
  return { selected, box: view.canvas.getActiveObject()!.getBoundingRect(), snapshot: engine.state.selection.objects }
}

const rect = (id: string, left: number, top: number, extra: Partial<DocObject> = {}): DocObject => ({
  id, type: 'rect', left, top, width: 100, height: 40, strokeWidth: 0, originX: 'center', originY: 'center', fill: '#7a64e0', ...extra,
})

afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose()
  document.body.replaceChildren()
})

describe('a template made from the selection', () => {
  it('keeps several objects where they are to each other', async () => {
    const { selected, box, snapshot } = await select([rect('a', 200, 100), rect('b', 500, 300), rect('c', 700, 500)], ['a', 'b'])
    // The live selection places its objects around its own centre, so it can't be the source.
    expect(snapshot.map((o) => o.left)).not.toEqual([200, 500])
    const template = selectionTemplate(selected, box)
    expect([template.width, template.height]).toEqual([400, 240])
    expect(template.pages[0].objects.map((o) => [o.id, o.left, o.top])).toEqual([['a', 50, 20], ['b', 350, 220]])
    expect(selected.map((o) => o.left)).toEqual([200, 500])
  })

  it('makes room for a turned object', async () => {
    const { selected, box } = await select([rect('a', 300, 300, { angle: 90 })], ['a'])
    const template = selectionTemplate(selected, box)
    expect([template.width, template.height]).toEqual([40, 100])
    const [object] = template.pages[0].objects
    expect(object.left).toBeCloseTo(20)
    expect(object.top).toBeCloseTo(50)
  })

  it('moves the frame of a placeholder picture along, in a group too, and leaves other children alone', () => {
    const slot = { cx: 300, cy: 200, width: 100, height: 40, angle: 0 }
    const child = rect('child', -10, 5, { slot })
    const objects = [rect('photo', 300, 200, { slot }), { ...rect('group', 300, 200), type: 'group', objects: [child] } as DocObject]
    const [photo, group] = selectionTemplate(objects, { left: 250, top: 180, width: 100, height: 40 }).pages[0].objects
    expect(photo).toMatchObject({ left: 50, top: 20, slot: { ...slot, cx: 50, cy: 20 } })
    expect((group.objects as DocObject[])[0]).toMatchObject({ left: -10, top: 5, slot: { cx: 50, cy: 20 } })
    expect(objects[0].slot).toEqual(slot)
  })
})
