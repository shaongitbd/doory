import { msg } from '@/i18n/catalog'
import { LayoutTemplate, Trash2 } from 'lucide-react'
import type { MyTemplate } from '@/lib/myTemplates'
import { formatRelative } from '@/lib/time'
import { Button } from '@/ui'
import styles from './MyTemplateCard.module.css'

export interface MyTemplateCardProps {
  template: MyTemplate
  onUse(template: MyTemplate): void
  using?: boolean
  onDelete?(template: MyTemplate): void
}

/** A personal template: its page shape stands in for a thumbnail, with the actions that apply where it is shown. */
export function MyTemplateCard({ template, onUse, using, onDelete }: MyTemplateCardProps) {
  return (
    <article className={styles.card}>
      <div className={styles.preview}>
        <span
          className={styles.shape}
          style={{ aspectRatio: `${template.document.width} / ${template.document.height}` }}
          aria-hidden="true"
        >
          <LayoutTemplate size={20} />
        </span>
      </div>
      <div className={styles.info}>
        <h3 className={styles.name} title={template.title}>
          {template.title}
        </h3>
        <p className={styles.meta}>
          {template.document.width} × {template.document.height} px · {formatRelative(template.createdAt)}
        </p>
      </div>
      <div className={styles.actions}>
        <Button size="sm" loading={using} onClick={() => onUse(template)}>
          {msg('Use template')}
        </Button>
        {onDelete ? (
          <Button size="sm" variant="ghost" leftIcon={<Trash2 size={15} />} onClick={() => onDelete(template)}>
            {msg('Delete')}
          </Button>
        ) : null}
      </div>
    </article>
  )
}
