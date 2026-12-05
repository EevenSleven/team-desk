import { createClient } from '@supabase/supabase-js'
import { ref } from 'vue'

import { validateConnection } from './connection'
const configKey = 'teamdesk:connection:v1'
const buildConfig = {
  url: import.meta.env.VITE_SUPABASE_URL,
  key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
}
export const bundledProject = Boolean(buildConfig.url || buildConfig.key)
export function saveConnection(url: string, key: string) {
  validateConnection(url.trim(), key.trim())
  localStorage.setItem(configKey, JSON.stringify({ url: url.trim(), key: key.trim() }))
}
export function clearConnection() {
  localStorage.removeItem(configKey)
}
function configuredClient() {
  const value = localStorage.getItem(configKey)
  const { url, key } = !bundledProject && value ? JSON.parse(value) : buildConfig
  if (!url && !key) return null
  validateConnection(url, key)
  return createClient(url, key, {
    auth: {
      detectSessionInUrl: true,
      flowType: 'implicit',
      storageKey: 'teamdesk:auth:' + new URL(url).host,
    },
  })
}
export function authRedirectTo() {
  try {
    const url = new URL(window.location.href)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
    if (url.hostname === 'tauri.localhost') return undefined
    return url.origin + '/'
  } catch {
    return undefined
  }
}
export const passwordRecovery = ref(false)
export let configError = ''
export const cloud = (() => {
  try {
    return configuredClient()
  } catch (error) {
    configError = String(error)
    return null
  }
})()
cloud?.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') passwordRecovery.value = true
})
