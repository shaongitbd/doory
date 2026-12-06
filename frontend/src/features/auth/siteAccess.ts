import type { AppConfig } from '@/types/api'

/** Sign-up is open unless the server closes it (SIGNUP_ENABLED=false). Servers that predate the setting are open. */
export function signupOpen(config: AppConfig): boolean {
  return config.features.signup !== false
}

/** Visitors may use the editor and the gallery without signing in, unless the server turns that off
 * (GUEST_ACCESS_ENABLED=false). Servers that predate the setting allow it. */
export function guestAccess(config: AppConfig): boolean {
  return config.features.guest_access !== false
}
