;(() => {
  const verifyURL = 'https://ymxnnsvoxqpqzopyetjz.supabase.co/auth/v1/verify'
  const publishableKey = 'sb_publishable_ZbnayyUVEX5Fj30KR3T8YQ_v8rQEZFG'
  const title = document.getElementById('title')
  const description = document.getElementById('description')
  const mark = document.querySelector('.mark')
  const retry = document.getElementById('retry')
  const states = {
    mail: ['mail', '验证注册邮箱', '请从 TeamDesk 发给你的注册邮件中点击「验证邮箱」。'],
    pending: ['pending', '正在验证邮箱', '正在与团队账号服务确认，请稍候。'],
    success: [
      'success',
      '邮箱已验证',
      '现在可以关闭此页，回到电脑上的 TeamDesk，用注册时的邮箱和密码登录。',
    ],
    expired: [
      'problem',
      '链接已过期或已使用',
      '如果之前点过验证链接，可以先回 TeamDesk 登录。若仍提示邮箱未验证，请使用最新的注册邮件，或联系团队管理员重新发送。',
    ],
    invalid: ['problem', '验证链接无效', '请从最新一封 TeamDesk 注册邮件打开完整的验证链接。'],
    network: [
      'problem',
      '暂时无法确认结果',
      '请检查网络后重新检查。如果刚才已经验证成功，也可以直接回 TeamDesk 登录。',
    ],
    limited: ['problem', '尝试次数过多', '请稍后再试。也可以稍后从注册邮件重新打开此页。'],
    interrupted: [
      'mail',
      '请重新打开注册邮件',
      '请点击邮件中的「验证邮箱」继续。若已经完成验证，可以直接回 TeamDesk 登录。',
    ],
  }
  function show(state) {
    const [icon, heading, detail] = states[state]
    mark.dataset.state = icon
    title.textContent = heading
    description.textContent = detail
    document.title = heading + ' · TeamDesk'
    retry.hidden = !['network', 'limited'].includes(state)
  }

  // Only the one-time signup proof is accepted. No address, callback URL or
  // credential supplied by the visitor can select a different Auth server.
  window.addEventListener('hashchange', () => {
    if (location.hash) location.reload()
  })
  const link = new URL(location.href)
  let proof = new URLSearchParams(link.hash.slice(1)).get('signup')
  if (!link.hash && !link.search) {
    const remembered = history.state?.teamdeskVerification
    show(
      ['success', 'expired', 'invalid', 'interrupted'].includes(remembered) ? remembered : 'mail',
    )
    return
  }
  function remember(state) {
    history.replaceState({ teamdeskVerification: state }, '', location.pathname)
  }
  // Scrub the address before contacting Auth; retain only a display state on refresh.
  remember('interrupted')
  if (!proof || !/^[a-zA-Z0-9_-]{16,256}$/.test(proof)) {
    remember('invalid')
    show('invalid')
    return
  }
  let running = false
  async function verify() {
    if (running || !proof) return
    running = true
    show('pending')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    let state = 'network'
    try {
      const response = await fetch(verifyURL, {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: controller.signal,
        headers: { apikey: publishableKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token_hash: proof, type: 'signup' }),
      })
      const result = await response.json().catch(() => null)
      if (response.ok && result?.user?.email_confirmed_at) state = 'success'
      else if (response.status === 429) state = 'limited'
      else if (result?.error_code === 'otp_expired') state = 'expired'
      else if ([400, 403, 422].includes(response.status)) state = 'invalid'
    } catch {
      // An interrupted response does not tell us whether the server confirmed the account.
    } finally {
      clearTimeout(timer)
      running = false
    }
    if (['success', 'invalid', 'expired'].includes(state)) {
      proof = null
      remember(state)
    }
    show(state)
  }
  retry.addEventListener('click', verify)
  if (document.prerendering) {
    document.addEventListener('prerenderingchange', verify, { once: true })
  } else {
    void verify()
  }
})()
