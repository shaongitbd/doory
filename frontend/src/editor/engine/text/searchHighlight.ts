import { Group, IText, type FabricObject } from 'fabric'
import type { TextMatch } from './search'
import { textCharacters } from './search'
import { asDory } from '../objects/dory'

/** Draw only on the editing overlay. Neither text selection nor document properties are changed. */
export function drawSearchHighlight(ctx: CanvasRenderingContext2D, roots: FabricObject[], match: TextMatch, color: string, px: number): void {
  let objects = roots
  let target: FabricObject | undefined
  for (const id of match.objectPath) {
    target = objects.find((o) => asDory(o).id === id)
    if (!target || !target.visible) return
    objects = target instanceof Group ? target.getObjects() : []
  }
  if (!target || !('text' in target) || target.text !== match.source) return
  ctx.save()
  try {
    target.transform(ctx)
    if (target instanceof IText && !target.path && !target.isEditing) {
      const selectionStart = textCharacters(match.source.slice(0, match.start)).length
      const selectionEnd = selectionStart + textCharacters(match.text).length
      const previous = target.selectionColor
      target.selectionColor = color
      ctx.globalAlpha = 0.28
      try {
        target._renderSelection(ctx, { selectionStart, selectionEnd }, target._getCursorBoundaries(selectionStart, true))
      } finally {
        target.selectionColor = previous
      }
    } else {
      ctx.strokeStyle = color
      ctx.lineWidth = 2 * px / (target.getObjectScaling().x || 1)
      ctx.strokeRect(-target.width / 2, -target.height / 2, target.width, target.height)
    }
  } finally {
    ctx.restore()
  }
}
