import { test, expect } from '@playwright/test'

test('登录后断线暂停写入，网络恢复后重新读取当前空间', async ({ page, context }) => {
  const origin = 'http://127.0.0.1:54321'
  const member = {
    user_id: '30000000-0000-4000-a000-000000000001',
    role: 'owner',
    display_name: '测试成员',
  }
  const workspace = { id: '30000000-0000-4000-a000-000000000002', name: '联调测试' }
  let title = '断网前的需求'
  let visibleToUser = true
  const user = {
    id: member.user_id,
    email: 'test@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
    created_at: new Date().toISOString(),
  }
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const access =
    encode({ alg: 'HS256', typ: 'JWT' }) +
    '.' +
    encode({ sub: user.id, role: 'authenticated', exp: Date.now() / 1000 + 3600 }) +
    '.fixture'
  await page.addInitScript(
    ({ origin }) =>
      localStorage.setItem(
        'teamdesk:connection:v1',
        JSON.stringify({ url: origin, key: 'sb_publishable_browser_fixture' }),
      ),
    { origin },
  )
  await page.routeWebSocket('**/realtime/**', () => {})
  await page.route(origin + '/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/rest/v1/rpc/claim_email_invitations') return route.fulfill({ json: [] })
    const json =
      path === '/auth/v1/token'
        ? {
            access_token: access,
            token_type: 'bearer',
            refresh_token: 'fixture',
            expires_in: 3600,
            user,
          }
        : path === '/auth/v1/user'
          ? user
          : path === '/rest/v1/workspaces'
            ? [workspace]
            : path === '/rest/v1/rpc/board_snapshot'
              ? {
                  members: [member],
                  requests: visibleToUser
                    ? [
                        {
                          id: 'ticket',
                          workspace_id: workspace.id,
                          title,
                          description: '',
                          author_id: user.id,
                          updated_by: user.id,
                          assignee_id: null,
                          status: 'todo',
                          archived: false,
                          version: 1,
                          updated_at: '',
                        },
                      ]
                    : [],
                }
              : null
    await route.fulfill({ status: json ? 200 : 404, json })
  })
  await page.goto('/')
  await page.getByRole('button', { name: '使用密码登录' }).click()
  await page.getByLabel('邮箱').fill(user.email)
  await page.getByLabel('密码', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('button', { name: /断网前的需求/ })).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByText('网络已断开')).toBeVisible()
  await expect(page.getByRole('button', { name: '新建需求' })).toBeDisabled()
  title = '恢复后的需求'
  await context.setOffline(false)
  await expect(page.getByRole('button', { name: /恢复后的需求/ })).toBeVisible()
  await expect(page.getByRole('button', { name: '新建需求' })).toBeEnabled()
  await page.getByRole('button', { name: /恢复后的需求/ }).click()
  visibleToUser = false
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /恢复后的需求/ })).toHaveCount(0)
})
