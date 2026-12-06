import { expect, test } from '@playwright/test'

test('注销账号需要主动确认和正确密码，完成后清除登录状态', async ({ page }) => {
  const origin = 'http://127.0.0.1:54321'
  const user = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'member@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: {},
  }
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  let signedIn = 0,
    challenges = 0,
    deleted = 0
  await page.addInitScript(
    (origin) =>
      localStorage.setItem(
        'teamdesk:connection:v1',
        JSON.stringify({ url: origin, key: 'sb_publishable_fixture' }),
      ),
    origin,
  )
  await page.route(origin + '/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/auth/v1/token') {
      if (route.request().postDataJSON().password !== 'Secret-example')
        return route.fulfill({
          status: 400,
          json: { error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
        })
      const session = ++signedIn
      const access = [
        encode({ alg: 'HS256', typ: 'JWT' }),
        encode({
          sub: user.id,
          session_id: 'session-' + session,
          exp: Math.floor(Date.now() / 1000) + 3600,
        }),
        'fixture',
      ].join('.')
      return route.fulfill({
        json: {
          access_token: access,
          refresh_token: 'fixture',
          expires_in: 3600,
          token_type: 'bearer',
          user,
        },
      })
    }
    if (path === '/auth/v1/user') return route.fulfill({ json: user })
    if (path === '/rest/v1/rpc/claim_email_invitations' || path === '/rest/v1/workspaces')
      return route.fulfill({ json: [] })
    if (path === '/rest/v1/rpc/begin_account_deletion') {
      challenges++
      return route.fulfill({ json: 'nonce-' + challenges })
    }
    if (path === '/rest/v1/rpc/delete_my_account') {
      expect(route.request().postDataJSON()).toEqual({ confirmation: 'nonce-2' })
      expect(signedIn).toBe(2)
      deleted++
      return route.fulfill({ status: 204 })
    }
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204 })
    return route.fulfill({ status: 404, json: { message: 'missing fixture' } })
  })
  await page.goto('/')
  await page.getByLabel('邮箱', { exact: true }).fill(user.email)
  await page.getByLabel('密码', { exact: true }).fill('Secret-example')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('heading', { name: '进入工作空间' })).toBeVisible()
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const open = page.getByRole('button', { name: '注销账号', exact: true })
  await open.click()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  expect(challenges).toBe(0)
  await open.click()
  const confirm = page.getByRole('button', { name: '永久注销账号', exact: true })
  await page.getByLabel('当前密码', { exact: true }).fill('wrong')
  await expect(confirm).toBeDisabled()
  await page.getByRole('checkbox', { name: /我确认永久注销/ }).check()
  await confirm.click()
  await expect(page.getByRole('alert')).toContainText('当前密码不正确')
  expect(deleted).toBe(0)
  await page.getByLabel('当前密码', { exact: true }).fill('Secret-example')
  await confirm.click()
  await expect(page.getByRole('heading', { name: '登录 TeamDesk' })).toBeVisible()
  await expect(page.getByText('账号已永久注销。')).toBeVisible()
  expect(deleted).toBe(1)
  await page.reload()
  await expect(page.getByRole('heading', { name: '登录 TeamDesk' })).toBeVisible()
})
