import { msg } from '@/i18n/catalog'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { errorMessage } from '@/features/dashboard/errorMessage'
import { designsApi } from '@/lib/api'
import { cloneDocument, type MyTemplate } from '@/lib/myTemplates'
import { useToast } from '@/ui'

/** Creates a new design from a personal template and opens it. */
export function useMyTemplateDesign() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [working, setWorking] = useState<string | null>(null)

  async function createFromTemplate(template: MyTemplate): Promise<void> {
    setWorking(template.id)
    try {
      const document = cloneDocument(template.document)
      const design = await designsApi.create({
        title: template.title,
        width: document.width,
        height: document.height,
        preset: document.meta?.presetId,
        document,
      })
      navigate(`/design/${design.id}`)
    } catch (error) {
      toast({ title: msg('Couldn’t create a design from this template'), description: errorMessage(error), variant: 'error' })
      setWorking(null)
    }
  }

  return { createFromTemplate, working }
}
