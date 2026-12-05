import { test, expect } from '@playwright/test'

const origin = 'http://127.0.0.1:54321'

async function openRecovery(
  page: import('@playwright/test').Page,
  recover: (route: import('@playwright/test').Route) => Promise<void>,
) {
  await page.addInitScript(
    ({ origin }) => {
      localStorage.setItem(
        'teamdesk:connection:v1',
        JSON.stringify({ url: origin, key: 'sb_publishable_browser_fixture' }),
      )
    },
    { origin },
  )
  await page.route(origin + '/**', recover)
  await page.goto('/')
  await page.getByRole('button', { name: '使用密码登录' }).click()
  await page.getByRole('button', { name: '忘记密码' }).click()
  await expect(page.getByRole('heading', { name: '找回密码' })).toBeVisible()
  await page.getByLabel('邮箱', { exact: true }).fill('one@example.test')
}

test('发信失败时明确说明重置邮件没有发出', async ({ page }) => {
  await openRecovery(page, async (route) => {
    if (new URL(route.request().url()).pathname === '/auth/v1/recover') {
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 500,
          error_code: 'unexpected_failure',
          msg: 'Error sending recovery email',
        }),
      })
    }
    return route.fulfill({ status: 404, json: { message: 'missing' } })
  })
  await page.getByRole('button', { name: '发送重置邮件' }).click()
  await expect(page.getByRole('status')).toContainText('没有发出')
  await expect(page.getByRole('status')).toContainText('发信')
  await expect(page.getByLabel('重置链接')).toHaveCount(0)
})

test('重置邮件要求点击链接，而不是输入验证码', async ({ page }) => {
  await openRecovery(page, async (route) => {
    if (new URL(route.request().url()).pathname === '/auth/v1/recover')
      return route.fulfill({ json: {} })
    return route.fulfill({ status: 404, json: { message: 'missing' } })
  })
  await page.getByRole('button', { name: '发送重置邮件' }).click()
  await expect(page.getByRole('status')).toContainText('点击重置链接')
  await expect(page.getByLabel('重置链接')).toHaveCount(0)
  await expect(page.getByLabel('邮箱验证码')).toHaveCount(0)
  await expect(page.getByRole('status')).not.toContainText('没有发出')
})
