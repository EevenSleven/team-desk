import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'

const site = 'https://eevensleven.github.io/team-desk/'
const verify = 'https://ymxnnsvoxqpqzopyetjz.supabase.co/auth/v1/verify'
const fakeProof = 'mock_signup_proof_for_browser_tests'
test.beforeEach(async ({ page }) => {
  await page.route(site + '**', async (route) => {
    const path = new URL(route.request().url()).pathname.slice('/team-desk/'.length) || 'index.html'
    const mime: Record<string, string> = {
      'index.html': 'text/html',
      'verify.js': 'application/javascript',
      'verify.css': 'text/css',
      'icon.svg': 'image/svg+xml',
    }
    if (!mime[path]) return route.abort()
    return route.fulfill({
      contentType: mime[path],
      body: await readFile(new URL('../web/verify/' + path, import.meta.url)),
    })
  })
})

async function openMail(page: Page) {
  const template = await readFile(
    new URL('../supabase/templates/confirm-signup.html', import.meta.url),
    'utf8',
  )
  const href = template.match(/href="([^"]+)"/)?.[1]
  expect(href).toBe(site + '#signup={{ .TokenHash }}')
  await page.goto(href!.replace('{{ .TokenHash }}', fakeProof))
}

test('手机上点击注册邮件，核实成功并清除验证参数', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  let count = 0
  await page.route(verify, async (route) => {
    count++
    expect(route.request().postDataJSON()).toEqual({ token_hash: fakeProof, type: 'signup' })
    expect(route.request().headers().apikey).toMatch(/^sb_publishable_/)
    expect(route.request().headers().referer).toBeUndefined()
    expect(new URL(page.url()).hash).toBe('')
    return route.fulfill({
      json: {
        user: { email_confirmed_at: '2026-12-06T09:00:00Z' },
        access_token: 'response-only',
        refresh_token: 'never-persist',
      },
    })
  })
  await openMail(page)
  await expect(page.getByRole('heading')).toHaveText('邮箱已验证')
  await expect(page.getByText(/回到电脑上的 TeamDesk/)).toBeVisible()
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length, history.state]),
  ).toEqual([0, 0, { teamdeskVerification: 'success' }])
  await page.reload()
  await expect(page.getByRole('heading')).toHaveText('邮箱已验证')
  expect(count).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test('过期、直接访问和错误链接都不会显示成功', async ({ page }) => {
  let attempts = 0
  await page.route(verify, (route) => {
    attempts++
    return route.fulfill({ status: 403, json: { error_code: 'otp_expired' } })
  })
  await page.goto(site)
  await expect(page.getByRole('heading')).toHaveText('验证注册邮箱')
  await page.goto('about:blank')
  await page.goto(site + '?access_token=untrusted')
  await expect(page.getByRole('heading')).toHaveText('验证链接无效')
  await expect(page).toHaveURL(site)
  expect(attempts).toBe(0)
  await openMail(page)
  await expect(page.getByRole('heading')).toHaveText('链接已过期或已使用')
  await expect(page.getByRole('button')).toHaveCount(0)
  expect(attempts).toBe(1)
})

test('网络中断可重试，限流或空响应不会被当作验证成功', async ({ page }) => {
  let count = 0
  await page.route(verify, async (route) => {
    count++
    if (count === 1) return route.abort('failed')
    if (count === 2) return route.fulfill({ status: 429, json: {} })
    if (count === 3) return route.fulfill({ json: {} })
    return route.fulfill({ json: { user: { email_confirmed_at: '2026-12-06T09:00:00Z' } } })
  })
  await openMail(page)
  await expect(page.getByRole('heading')).toHaveText('暂时无法确认结果')
  await page.getByRole('button', { name: '重新检查' }).click()
  await expect(page.getByRole('heading')).toHaveText('尝试次数过多')
  await page.getByRole('button', { name: '重新检查' }).click()
  await expect(page.getByRole('heading')).toHaveText('暂时无法确认结果')
  await page.getByRole('button', { name: '重新检查' }).click()
  await expect(page.getByRole('heading')).toHaveText('邮箱已验证')
})
