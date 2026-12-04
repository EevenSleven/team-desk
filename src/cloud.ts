import { createClient } from '@supabase/supabase-js'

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
    auth: { detectSessionInUrl: false, storageKey: 'teamdesk:auth:' + new URL(url).host },
  })
}
export let configError = ''
export const cloud = (() => {
  try {
    return configuredClient()
  } catch (error) {
    configError = String(error)
    return null
  }
})()
