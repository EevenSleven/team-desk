export function validateConnection(url: string, key: string) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) && url !== 'http://127.0.0.1:54321')
    throw Error('请输入独立项目的 https://项目编号.supabase.co 地址，或本机开发地址。')
  if (key.startsWith('sb_publishable_') && key.length > 16) return
  try {
    if (
      JSON.parse(atob(key.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).role === 'anon'
    )
      return
  } catch {}
  throw Error('请输入 publishable key 或 anon 公钥。')
}
