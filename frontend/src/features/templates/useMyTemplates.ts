import { useMemo, useSyncExternalStore } from 'react'
import { myTemplatesKey, parseMyTemplates, subscribeMyTemplates } from '@/lib/myTemplates'
import { safeGetItem } from '@/lib/storage'

/** The personal templates stored for an owner (see `lib/myTemplates`), kept in sync within the tab. */
export function useMyTemplates(owner: string) {
  const raw = useSyncExternalStore(subscribeMyTemplates, () => safeGetItem(myTemplatesKey(owner)), () => null)
  return useMemo(() => parseMyTemplates(raw), [raw])
}
