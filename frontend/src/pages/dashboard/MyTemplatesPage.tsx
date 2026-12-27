import { msg } from '@/i18n/catalog'
import { Bookmark } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { MyTemplateCard } from '@/features/templates/MyTemplateCard'
import { useMyTemplateDesign } from '@/features/templates/useMyTemplateDesign'
import { useMyTemplates } from '@/features/templates/useMyTemplates'
import { collectLocalAssetIds } from '@/lib/document'
import { localRepository } from '@/lib/local'
import { myTemplatesOwner, removeMyTemplate, type MyTemplate } from '@/lib/myTemplates'
import { usePageTitle } from '@/lib/usePageTitle'
import { ConfirmDialog, EmptyState } from '@/ui'
import pageStyles from './pageStyles.module.css'
import styles from './MyTemplatesPage.module.css'

/** Designs the user kept as personal templates, stored in this browser. */
export default function MyTemplatesPage() {
  usePageTitle(msg('My templates'))
  const { user } = useAuth()
  const owner = myTemplatesOwner(user?.id)
  const templates = useMyTemplates(owner)
  const { createFromTemplate, working } = useMyTemplateDesign()
  const [pendingDelete, setPendingDelete] = useState<MyTemplate | null>(null)

  function deleteTemplate() {
    if (!pendingDelete) return
    if (removeMyTemplate(owner, pendingDelete.id)) {
      void localRepository.deleteAssetsIfUnused(collectLocalAssetIds(pendingDelete.document)).catch(() => undefined)
    }
    setPendingDelete(null)
  }

  return (
    <div className={pageStyles.page}>
      <header className={pageStyles.heading}>
        <h1 className={pageStyles.title}>{msg('My templates')}</h1>
        <p className={pageStyles.lead}>{msg('Designs you saved as templates. They are kept in this browser only, for your account.')}</p>
      </header>

      {templates.length === 0 ? (
        <EmptyState
          icon={<Bookmark size={28} />}
          title={msg('No saved templates yet')}
          description={msg('Choose “Save as my template” in the menu of a design, or right-click a selection in the editor, to keep it here.')}
        />
      ) : (
        <div className={styles.grid}>
          {templates.map((template) => (
            <MyTemplateCard
              key={template.id}
              template={template}
              onUse={createFromTemplate}
              using={working === template.id}
              onDelete={setPendingDelete}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={msg('Delete this template?')}
        description={pendingDelete ? msg('“{title}” will be removed from this browser. Designs already made from it are not affected.', { title: pendingDelete.title }) : undefined}
        confirmLabel={msg('Delete template')}
        tone="danger"
        onConfirm={deleteTemplate}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
