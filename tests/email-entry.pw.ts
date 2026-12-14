import { test, expect } from '@playwright/test'

test('受邀邮箱验证后直接进入团队，下次启动保留登录', async ({ page }) => {
  const origin = 'http://127.0.0.1:54321'
  const space = { id: 'space', name: '团队共享空间' }
  const user = {
    id: '31f07d60-c14a-4046-9971-78988bc43038',
    email: 'peer@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
    created_at: new Date().toISOString(),
  }
  const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url')
  const access =
    encode({ alg: 'HS256', typ: 'JWT' }) +
    '.' +
    encode({ sub: user.id, role: 'authenticated', exp: Date.now() / 1000 + 3600 }) +
    '.fixture'
  const secondSpace = { id: 'another', name: '第二工作空间' }
  const code = 'TD-1234ABCD5678ABCD1234'
  let acceptedSecond = false
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => sessionStorage.setItem('test-copied', value) },
    }),
  )
  let verified = false,
    joined = false
  await page.addInitScript(
    ({ origin }) =>
      localStorage.setItem(
        'teamdesk:connection:v1',
        JSON.stringify({ url: origin, key: 'sb_publishable_browser_fixture' }),
      ),
    { origin: process.env.TEAMDESK_TEST_PRESET === '1' ? 'https://old-team.supabase.co' : origin },
  )
  await page.routeWebSocket('**/realtime/**', () => {})
  await page.route(origin + '/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/auth/v1/signup') {
      expect(route.request().postDataJSON().password).toBe('Register-example')
      return route.fulfill({ json: { id: user.id, email: user.email } })
    }
    if (path === '/auth/v1/token' && route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toMatchObject({
        email: user.email,
        password: 'Register-example',
      })
      verified = true
      return route.fulfill({
        json: {
          access_token: access,
          refresh_token: 'fixture',
          token_type: 'bearer',
          expires_in: 3600,
          user,
        },
      })
    }
    if (path === '/auth/v1/otp' || path === '/auth/v1/verify')
      return route.fulfill({ status: 400, json: { message: '登录不使用验证码或魔法链接' } })
    if (path === '/auth/v1/user') return route.fulfill({ json: user })
    if (path === '/rest/v1/rpc/claim_email_invitations') {
      expect(verified).toBe(true)
      const accepted = joined ? [] : [space.id]
      joined = true
      return route.fulfill({ json: accepted })
    }
    if (path === '/rest/v1/rpc/workspace_invite_code') {
      const other = route.request().postDataJSON().space === secondSpace.id
      return route.fulfill({
        json: {
          code: other ? 'TD-AAAA1111BBBB2222CCCC' : code,
          expires_at: new Date(Date.now() + 86400000).toISOString(),
          valid_seconds: 86400,
        },
      })
    }
    if (path === '/rest/v1/rpc/accept_invite') {
      expect(route.request().postDataJSON().invitation).toBe('TD-AAAA1111BBBB2222CCCC')
      acceptedSecond = true
      return route.fulfill({ json: secondSpace.id })
    }
    if (path === '/rest/v1/workspaces')
      return route.fulfill({ json: acceptedSecond ? [space, secondSpace] : joined ? [space] : [] })
    if (path === '/rest/v1/rpc/board_snapshot')
      return route.fulfill({
        json: {
          members: [
            { user_id: 'owner', display_name: '管理员', role: 'owner' },
            { user_id: 'pal', display_name: '搭档', role: 'member' },
            { user_id: user.id, display_name: '同事', role: 'member' },
          ],
          requests: [],
        },
      })
    return route.fulfill({ status: 404, json: { message: path } })
  })
  await page.goto('/')
  if (process.env.TEAMDESK_TEST_PRESET === '1') {
    await expect(page.getByRole('button', { name: '设置项目连接' })).toHaveCount(0)
  }
  await expect(page.getByLabel('密码', { exact: true })).toBeVisible()
  await expect(page.getByLabel('邮箱验证码')).toHaveCount(0)
  await expect(page.getByText('点击后即可进入')).toHaveCount(0)
  await page.getByRole('button', { name: '注册新账号' }).click()
  await page.getByLabel('显示名称').fill('同事')
  await page.getByLabel('邮箱', { exact: true }).fill(user.email)
  await page.getByLabel('密码', { exact: true }).fill('Register-example')
  await page.getByLabel('确认密码', { exact: true }).fill('Register-example')
  await page.getByRole('button', { name: '注册账号' }).click()
  await expect(page.getByRole('status')).toContainText('请前往邮箱完成验证，然后回到 TeamDesk 登录')
  await expect(page.getByRole('heading', { name: '团队需求池' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '登录 TeamDesk' })).toBeVisible()
  expect(joined).toBe(false)
  await page.getByLabel('邮箱', { exact: true }).fill(user.email)
  await page.getByLabel('密码', { exact: true }).fill('Register-example')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('heading', { name: '团队需求池' })).toBeVisible()
  await expect(page.getByRole('button', { name: /团队共享空间/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: '团队需求池' })).toBeVisible()
  expect(verified).toBe(true)
  const names = page.locator('.group-head h2')
  await expect(names).toHaveText(['同事', '管理员', '搭档'])
  await page
    .getByRole('button', { name: '调整搭档的位置' })
    .dragTo(page.getByRole('button', { name: '调整管理员的位置' }))
  await expect(names).toHaveText(['同事', '搭档', '管理员'])
  await page.getByRole('button', { name: '空间管理', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByLabel('当前空间邀请码')).toHaveValue(code)
  await page.getByRole('button', { name: '复制邀请码' }).click()
  await expect(page.getByRole('status')).toHaveText('邀请码已复制')
  expect(await page.evaluate(() => sessionStorage.getItem('test-copied'))).toBe(code)
  await expect(page.getByLabel('按邮箱邀请')).toHaveCount(0)
  await page.getByRole('button', { name: /团队共享空间/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '加入空间', exact: true }).click()
  await dialog.getByLabel('邀请码', { exact: true }).fill('TD-AAAA1111BBBB2222CCCC')
  await dialog.locator('button[type=submit],button.primary').click()
  await expect(page.getByRole('heading', { name: '团队需求池' })).toBeVisible()
  await expect(names).toHaveText(['同事', '管理员', '搭档'])
  await page.getByRole('button', { name: '空间管理', exact: true }).click()
  await expect(page.getByLabel('当前空间邀请码')).toHaveValue('TD-AAAA1111BBBB2222CCCC')
  await page.reload()
  await expect(page.locator('.space-switch')).toContainText(secondSpace.name)
  await page.locator('.space-switch').click()
  await dialog.getByRole('combobox', { name: '当前空间' }).selectOption(space.id)
  await expect(page.locator('.space-switch')).toContainText(space.name)
  await page.reload()
  await expect(page.locator('.space-switch')).toContainText(space.name)
  await expect(names).toHaveText(['同事', '搭档', '管理员'])
})
