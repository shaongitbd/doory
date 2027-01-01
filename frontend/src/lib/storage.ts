/** localStorage access that never throws (private mode, blocked storage, SSR/tests). */
export function safeGetItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

/** Null when the keys can't be read, which is not the same as there being none. */
export function safeKeys(): string[] | null {
  try {
    return Object.keys(window.localStorage)
  } catch {
    return null
  }
}

export function safeSetItem(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function safeRemoveItem(key: string): void {
  try {
    window.localStorage.removeItem(key)
  } catch {
    /* storage unavailable: nothing to remove */
  }
}
