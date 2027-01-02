import { Group, Textbox } from 'fabric'
import { drawSearchHighlight } from './searchHighlight'
import { serializeObject } from '../serialization'
import { asDory } from '../objects/dory'
import type { TextMatch } from './search'

function fixture(grouped = false) {
  const text = new Textbox('Summer sale', { left: 30, top: 30, width: 200, fontSize: 24, fontFamily: 'sans-serif', originX: 'left', originY: 'top' })
  asDory(text).id = 'text'
  const group = new Group([text], { angle: 10, scaleX: 1.2 })
  asDory(group).id = 'group'
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 400
  const ctx = canvas.getContext('2d')!
  const match: TextMatch = { pageId: 'p1', objectPath: grouped ? ['group', 'text'] : ['text'], source: text.text, text: 'Summer', start: 0, end: 6, replaceable: true }
  if (!grouped) group.remove(text)
  return { text, roots: grouped ? [group] : [text], ctx, match }
}
const hasInk = (ctx: CanvasRenderingContext2D) => ctx.getImageData(0, 0, 400, 400).data.some((value, i) => i % 4 === 3 && value > 0)

describe('search highlight overlay', () => {
  it.each([false, true])('highlights a text range without changing the saved object or selection (grouped %s)', (grouped) => {
    const { roots, ctx, match, text } = fixture(grouped)
    const before = serializeObject(roots[0])
    const selection = [text.selectionStart, text.selectionEnd, text.selectionColor]
    drawSearchHighlight(ctx, roots, match, '#7a64e0', 1)
    expect(hasInk(ctx)).toBe(true)
    expect(serializeObject(roots[0])).toEqual(before)
    expect([text.selectionStart, text.selectionEnd, text.selectionColor]).toEqual(selection)
  })

  it('does not highlight stale results or hidden layers', () => {
    const { roots, ctx, match, text } = fixture()
    drawSearchHighlight(ctx, roots, { ...match, source: 'Old text' }, '#7a64e0', 1)
    expect(hasInk(ctx)).toBe(false)
    text.visible = false
    drawSearchHighlight(ctx, roots, match, '#7a64e0', 1)
    expect(hasInk(ctx)).toBe(false)
  })
})
