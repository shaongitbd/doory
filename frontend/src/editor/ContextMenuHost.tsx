import { Bookmark } from 'lucide-react'
import { newId } from '@/lib/document'
import { currentMyTemplatesOwner, saveMyTemplate } from '@/lib/myTemplates'
import { SCHEMA_VERSION, type DoryDocument } from '@/types/document'
import { useLocale } from '@/i18n/useLocale'
import { contextMenuItems } from './contextMenuItems'
import { useEditor, useEditorState } from './context'
import { t } from './strings'
import { Menu } from './ui/Menu'

/** Right-click menu built from the command registry. */
export function ContextMenuHost() {
  useLocale()
  const editor = useEditor()
  const menu = useEditorState((s) => s.ui.contextMenu)
  const selection = useEditorState((s) => s.selection)
  // Built on every render (not memoized), so the labels follow a language change.
  const items = menu ? contextMenuItems(editor, selection) : []

  function saveSelectionAsTemplate(): void {
    const bounds = selection.bounds
    if (!bounds || selection.objects.length === 0) return
    // A one-page document the size of the selection, with the objects moved to its top-left corner.
    const templateDocument: DoryDocument = {
      schemaVersion: SCHEMA_VERSION,
      width: Math.max(1, Math.round(bounds.width)),
      height: Math.max(1, Math.round(bounds.height)),
      unit: 'px',
      pages: [
        {
          id: newId(),
          background: { type: 'solid', color: '#ffffff' },
          // Only the top-level objects move: a group's children keep their coordinates relative to it.
          objects: selection.objects.map((object) => ({
            ...object,
            left: typeof object.left === 'number' ? object.left - bounds.x : object.left,
            top: typeof object.top === 'number' ? object.top - bounds.y : object.top,
          })),
        },
      ],
    }
    const title = editor.state.title?.trim() ? `${editor.state.title.trim()} selection` : 'Selection'
    const result = saveMyTemplate(currentMyTemplatesOwner(), { title, document: templateDocument })
    if (result.ok) editor.toast('Saved selection as your template', 'success')
    else if (result.reason === 'too-large') editor.toast('The selection is too large to save as a template', 'error')
    else editor.toast('Couldn’t save the template in this browser', 'error')
  }

  if (menu && selection.ids.length > 0 && selection.bounds && selection.objects.length > 0) {
    items.push({ id: 'my-template-sep', separator: true })
    items.push({ id: 'my-template.save', label: 'Save selection as my template', icon: <Bookmark size={16} />, onSelect: saveSelectionAsTemplate })
  }

  if (!menu) return null
  return <Menu label={t.context.copy} items={items} at={{ x: menu.x, y: menu.y }} onClose={() => editor.patchUi({ contextMenu: null })} />
}
