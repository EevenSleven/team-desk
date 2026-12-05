export type RecoveryProof =
  | { otp: string }
  | { code: string }
  | { token_hash: string }
  | { access_token: string; refresh_token: string }

export function parseRecovery(input: string): RecoveryProof | null {
  const text = input.trim()
  if (/^\d{6,8}$/.test(text)) return { otp: text }
  try {
    const url = new URL(text)
    const code = url.searchParams.get('code')
    if (code) return { code }
    const token = url.searchParams.get('token') || url.searchParams.get('token_hash')
    if (token) return { token_hash: token }
    const hash = new URLSearchParams(url.hash.replace(/^#/, ''))
    const accessToken = hash.get('access_token')
    const refreshToken = hash.get('refresh_token')
    if (accessToken && refreshToken)
      return { access_token: accessToken, refresh_token: refreshToken }
  } catch {
    return null
  }
  return null
}

export function recoveryMailError(error: { message?: string; code?: string; status?: number }) {
  const code = `${error.code ?? ''}`.toLowerCase()
  const message = `${error.message ?? ''}`.toLowerCase()
  if (code.includes('over_email_send_rate_limit') || message.includes('rate limit'))
    return '发送过于频繁，请稍后再试。重置邮件还没有发出。'
  const undeliverable =
    code.includes('unexpected_failure') ||
    code.includes('email_address_not_authorized') ||
    code.includes('email_provider_disabled') ||
    code.includes('hook_timeout') ||
    message.includes('error sending') ||
    message.includes('smtp') ||
    message.includes('mailer') ||
    message.includes('email provider') ||
    message.includes('not authorized') ||
    error.status === 500
  if (undeliverable)
    return '重置邮件没有发出。当前团队项目还不能把邮件送到这个邮箱，通常是还没有配置可用的发信服务。请管理员在 Supabase 配置自定义 SMTP，或在控制台直接重置密码。'
  return error.message || '无法发送重置邮件'
}
