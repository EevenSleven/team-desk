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
let sessionStorageKey = ''
function configuredClient() {
  const value = localStorage.getItem(configKey)
  const { url, key } = !bundledProject && value ? JSON.parse(value) : buildConfig
  if (!url && !key) return null
  validateConnection(url, key)
  sessionStorageKey = 'teamdesk:auth:' + new URL(url).host
  return createClient(url, key, {
    auth: { detectSessionInUrl: false, storageKey: sessionStorageKey },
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

export async function deleteMyAccount(email: string, userId: string, password: string) {
  if (!cloud) throw Error('请先登录团队账号')
  const started = await cloud.rpc('begin_account_deletion')
  if (started.error?.code === 'PGRST202')
    throw Error('请管理员先在团队项目运行 TeamDesk 0.4.3 升级 SQL。')
  if (started.error) throw started.error
  const verified = await cloud.auth.signInWithPassword({ email, password })
  if (verified.error?.code === 'invalid_credentials') throw Error('当前密码不正确，请重新输入。')
  if (verified.error) throw verified.error
  if (verified.data.user?.id !== userId) throw Error('当前账号已切换，请重新确认。')
  const result = await cloud.rpc('delete_my_account', { confirmation: started.data })
  if (result.error) throw result.error

  // The database has already removed all server sessions. Also discard the
  // cached local credentials if the network drops before the logout response.
  try {
    await cloud.auth.signOut({ scope: 'local' })
  } finally {
    localStorage.removeItem(sessionStorageKey)
    localStorage.removeItem(sessionStorageKey + '-user')
    localStorage.removeItem(sessionStorageKey + '-code-verifier')
    sessionStorage.setItem('teamdesk:account-deleted', '1')
    location.reload()
  }
}
