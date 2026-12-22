import { Bookmark } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { MyTemplateCard } from '@/features/templates/MyTemplateCard'
import { useMyTemplateDesign } from '@/features/templates/useMyTemplateDesign'
import { useMyTemplates } from '@/features/templates/useMyTemplates'
import { myTemplatesOwner, removeMyTemplate, type MyTemplate } from '@/lib/myTemplates'
import { usePageTitle } from '@/lib/usePageTitle'
import { ConfirmDialog, EmptyState } from '@/ui'
import pageStyles from './pageStyles.module.css'
import styles from './MyTemplatesPage.module.css'

/** Designs the user kept as personal templates, stored in this browser. */
export default function MyTemplatesPage() {
  usePageTitle('My templates')
  const { user } = useAuth()
  const owner = myTemplatesOwner(user?.id)
  const templates = useMyTemplates(owner)
  const { createFromTemplate, working } = useMyTemplateDesign()
  const [pendingDelete, setPendingDelete] = useState<MyTemplate | null>(null)

  function deleteTemplate() {
    if (!pendingDelete) return
    removeMyTemplate(owner, pendingDelete.id)
    setPendingDelete(null)
  }

  return (
    <div className={pageStyles.page}>
      <header className={pageStyles.heading}>
        <h1 className={pageStyles.title}>My templates</h1>
        <p className={pageStyles.lead}>Designs you saved as templates. They live in this browser and belong to your account.</p>
      </header>

      {templates.length === 0 ? (
        <EmptyState
          icon={<Bookmark size={28} />}
          title="No saved templates yet"
          description="Open the actions menu of a design and choose “Save as my template”. You can also right-click a selection in the editor."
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
        title="Delete this template?"
        description={pendingDelete ? `“${pendingDelete.title}” will be removed from this browser. Designs already made from it are not affected.` : undefined}
        confirmLabel="Delete template"
        tone="danger"
        onConfirm={deleteTemplate}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
