import { test, expect } from '@playwright/test'

test('密码独立显隐，注册前必须精确确认，切换回登录时重新隐藏', async ({ page }) => {
  const origin = 'http://127.0.0.1:54321'
  const signupRequests: object[] = []
  await page.addInitScript(
    ({ origin }) => {
      localStorage.setItem(
        'teamdesk:connection:v1',
        JSON.stringify({ url: origin, key: 'sb_publishable_browser_fixture' }),
      )
    },
    { origin },
  )
  await page.route(origin + '/**', async (route) => {
    if (new URL(route.request().url()).pathname === '/auth/v1/signup') {
      signupRequests.push(route.request().postDataJSON())
      return route.fulfill({ json: { id: 'test-user', email: 'peer@example.test' } })
    }
    return route.abort()
  })
  await page.goto('/')
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText('登录 TeamDesk')
  await expect(page.getByLabel('密码', { exact: true })).toBeVisible()
  const password = page.getByLabel('密码', { exact: true })
  const confirmation = page.getByLabel('确认密码', { exact: true })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(confirmation).toHaveCount(0)
  await expect(password).toHaveAttribute('type', 'password')
  await expect(password).toHaveAttribute('autocomplete', 'current-password')
  await password.fill('login-example')
  await button('显示密码').focus()
  await button('显示密码').press('Space')
  await expect(password).toHaveAttribute('type', 'text')
  await expect(password).toHaveValue('login-example')

  await button('注册新账号').click()
  await expect(heading).toHaveText('注册 TeamDesk')
  await button('已有账号？登录').click()
  await expect(heading).toHaveText('登录 TeamDesk')
  await button('注册新账号').click()
  await expect(heading).toHaveText('注册 TeamDesk')
  await expect(password).toHaveValue('')
  await expect(password).toHaveAttribute('type', 'password')
  await expect(password).toHaveAttribute('autocomplete', 'new-password')
  await expect(confirmation).toHaveAttribute('type', 'password')
  await page.getByLabel('显示名称').fill('同事')
  await page.getByLabel('邮箱', { exact: true }).fill('peer@example.test')
  await password.fill('Register-example')
  await button('注册账号').click()
  await expect(confirmation).toBeFocused()
  await confirmation.fill('Register-example ')
  await button('注册账号').click()
  await expect(page.getByRole('alert')).toHaveText('两次输入的密码不一致，请重新确认。')
  await expect(confirmation).toBeFocused()
  await confirmation.fill('Register-example')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await button('显示确认密码').click()
  await expect(confirmation).toHaveAttribute('type', 'text')
  await expect(password).toHaveAttribute('type', 'password')
  await button('显示密码').click()
  await button('隐藏确认密码').click()
  await expect(password).toHaveAttribute('type', 'text')
  await expect(confirmation).toHaveAttribute('type', 'password')
  expect(signupRequests).toHaveLength(0)
  await button('注册账号').click()
  await expect(page.getByRole('status')).toContainText('请前往邮箱完成验证，然后回到 TeamDesk 登录')
  await expect(page.getByRole('heading', { name: '团队需求池' })).toHaveCount(0)
  await expect(heading).toHaveText('登录 TeamDesk')
  expect(signupRequests).toHaveLength(1)
  expect(signupRequests[0]).toMatchObject({
    email: 'peer@example.test',
    password: 'Register-example',
  })
  expect(signupRequests[0]).not.toHaveProperty('confirmation')
  await expect(confirmation).toHaveCount(0)
  await expect(password).toHaveAttribute('type', 'password')
  await expect(password).toHaveValue('')
})
