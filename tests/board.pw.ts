import { test, expect } from '@playwright/test'
import pkg from '../package.json' with { type: 'json' }
import { miniSize } from '../src/window-layout'

test('完整窗口和迷你窗口的设置顶部都显示当前版本', async ({ page }) => {
  await page.goto('/')
  for (const size of [{ width: 1100, height: 760 }, miniSize, { width: 360, height: 420 }]) {
    await page.setViewportSize(size)
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await expect(page.getByText(`当前版本 ${pkg.version}`, { exact: true })).toBeInViewport()
    await page.getByRole('button', { name: '返回工作台' }).click()
  }
})

test('修改自己的显示名称并保存双人可见需求', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '设置' })).toBeVisible()
  await page.getByRole('radio', { name: '海蓝' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ocean')
  await page.getByLabel('我的显示名称').fill('需求发起人')
  await page.getByRole('button', { name: '保存名称' }).click()
  await expect(page.getByRole('status')).toHaveText('显示名称已保存')
  await page.getByRole('button', { name: '返回工作台', exact: true }).click()
  await page.getByRole('button', { name: '新建需求', exact: true }).click()
  await page.getByLabel('需求标题').fill('私下讨论')
  await page.getByLabel('仅提出人和当前处理人可见').check()
  await page.getByRole('button', { name: '保存需求' }).click()
  await expect(page.getByRole('alert')).toContainText('选择处理人')
  await page.getByRole('checkbox', { name: '陈予', exact: true }).check()
  await page.getByRole('button', { name: '保存需求' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ocean')
  await expect(page.getByRole('heading', { name: '需求发起人' })).toBeVisible()
  await expect(page.getByRole('button', { name: /私下讨论/ }).getByLabel('私密需求')).toHaveCount(2)
  await page
    .getByRole('region', { name: '陈予的需求清单' })
    .getByRole('button', { name: /私下讨论/ })
    .click()
  await expect(page.getByLabel('仅提出人和当前处理人可见')).toBeChecked()
})
test('完整需求生命周期、跨窗口同步与旧版本冲突', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '团队需求池' })).toBeVisible()
  await page.getByRole('button', { name: '新建需求' }).click()
  await page.getByLabel('需求标题').fill('试用协作清单')
  await page.getByRole('checkbox', { name: '陈予', exact: true }).check()
  await page.getByRole('button', { name: '保存需求' }).click()
  const entry = page
    .getByRole('region', { name: '林禾的需求清单' })
    .getByRole('button', { name: /试用协作清单/ })
  await expect(entry).toBeVisible()
  const peer = await context.newPage()
  await peer.goto('/')
  await peer
    .getByRole('region', { name: '陈予的需求清单' })
    .getByRole('button', { name: /试用协作清单/ })
    .click()
  await entry.click()
  await page.getByRole('combobox', { name: '状态', exact: true }).selectOption('done')
  await page.getByRole('button', { name: '保存需求' }).click()
  await peer.getByLabel('需求标题').fill('旧版修改')
  await peer.getByRole('button', { name: '保存需求' }).click()
  await expect(peer.getByRole('alert')).toContainText('其他成员修改或删除')
  await peer.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(
    peer
      .getByRole('region', { name: '陈予的需求清单' })
      .getByRole('button', { name: /试用协作清单/ }),
  ).toContainText('已完成')
  await entry.click()
  await page.getByRole('button', { name: '归档', exact: true }).click()
  await expect(entry).toHaveCount(0)
  await page.getByRole('button', { name: /^已归档/ }).click()
  await entry.click()
  await page.getByRole('button', { name: '移出归档' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    peer
      .getByRole('region', { name: '陈予的需求清单' })
      .getByRole('button', { name: /试用协作清单/ }),
  ).toBeVisible()
  await page.reload()
  await entry.click()
  await page.getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('button', { name: '确认删除' }).click()
  await expect(
    peer
      .getByRole('region', { name: '陈予的需求清单' })
      .getByRole('button', { name: /试用协作清单/ }),
  ).toHaveCount(0)
})
test('小窗口导航和项目连接校验', async ({ page }) => {
  await page.setViewportSize({ width: 410, height: 560 })
  await page.goto('/')
  await page.getByRole('combobox', { name: '需求视图' }).selectOption('mine')
  await page.getByLabel('搜索需求').fill('不存在的关键词')
  await expect(page.getByText('没有匹配的需求')).toBeVisible()
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('button', { name: '连接项目' }).click()
  await page.getByLabel('项目地址').fill('https://example.com')
  await page.getByLabel('客户端公钥').fill('invalid')
  await page.getByRole('dialog').getByRole('button', { name: '连接项目' }).click()
  await expect(page.getByRole('status')).toContainText('独立项目')
})

test('两张成员清单在窄窗同时可见，完整窗口保持同尺寸', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 })
  await page.goto('/')
  const card = page.locator('.group')
  const first = await card.first().boundingBox()
  const second = await card.nth(1).boundingBox()
  const row = await card.first().getByRole('button').first().boundingBox()
  expect(first!.y).toBe(second!.y)
  await page.setViewportSize({ width: 410, height: 600 })
  const compact = await card.first().boundingBox()
  const below = await card.nth(1).boundingBox()
  const compactRow = await card.first().getByRole('button').first().boundingBox()
  expect(compact!.width).toBe(first!.width)
  expect(compact!.height).toBe(first!.height)
  expect(compactRow!.height).toBe(row!.height)
  expect(compactRow!.width).toBe(row!.width)
  expect(below!.x).toBe(compact!.x)
  expect(below!.y).toBeGreaterThanOrEqual(compact!.y + compact!.height)
  expect(below!.y + below!.height).toBeLessThanOrEqual(600)
})

test('每位成员可看完前四项，只有超过四项的清单需要独立滚动', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '团队需求池' })).toBeVisible()
  await page.evaluate(() => {
    const key = 'teamdesk:demo:v1'
    const board = JSON.parse(localStorage.getItem(key)!)
    const sample = board.requests[0]
    board.requests = [
      { owner: 'self', count: 4 },
      { owner: 'chen', count: 8 },
      { owner: 'xu', count: 2 },
    ].flatMap(({ owner, count }) =>
      Array.from({ length: count }, (_, i) => ({
        ...sample,
        id: owner + '-' + i,
        title: '测试需求 ' + (i + 1),
        author_id: owner,
        assignee_ids: [owner],
      })),
    )
    localStorage.setItem(key, JSON.stringify(board))
  })

  for (const [width, height] of [
    [1100, 760],
    [410, 600],
    [360, 600],
  ]) {
    await page.setViewportSize({ width, height })
    await page.reload()
    const lists = page.locator('.group-list')
    await expect(lists).toHaveCount(3)
    for (const [index, count] of [4, 8, 2].entries()) {
      const list = lists.nth(index)
      const rows = list.locator('.ticket')
      await expect(rows).toHaveCount(count)
      const layout = await list.evaluate((el) => {
        const bounds = el.getBoundingClientRect()
        const visible = [...el.querySelectorAll('.ticket')].filter((row) => {
          const { top, bottom } = row.getBoundingClientRect()
          return top >= bounds.top && bottom <= bounds.bottom
        })
        return { visible: visible.length, scrollable: el.scrollHeight > el.clientHeight }
      })
      expect(layout).toEqual({ visible: Math.min(count, 4), scrollable: count > 4 })
      if (index < 2) await expect(rows.nth(3)).toBeInViewport({ ratio: 1 })
    }
    const longList = lists.nth(1)
    await longList.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect(longList.locator('.ticket').last()).toBeInViewport({ ratio: 1 })
    await expect(lists.first().locator('.ticket').first()).toBeInViewport({ ratio: 1 })
  }
})

test('紧急灯跟随处理人和状态，减少动态效果时常亮', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '新建需求' }).click()
  await page.getByLabel('需求标题').fill('核对报价')
  await page.getByLabel('紧急需求', { exact: true }).check()
  const assignee = (name: string) => page.getByRole('checkbox', { name, exact: true })
  const status = page.getByRole('combobox', { name: '状态', exact: true })
  const save = page.getByRole('button', { name: '保存需求' })
  const ticket = page
    .getByRole('region', { name: '林禾的需求清单' })
    .getByRole('button', { name: /核对报价/ })
  const light = ticket.getByRole('img', { name: '指派给我的紧急需求' })
  await assignee('陈予').check()
  await save.click()
  await expect(light).toHaveCount(0)
  await ticket.click()
  await assignee('陈予').uncheck()
  await assignee('林禾').check()
  await status.selectOption({ label: '待修改' })
  await save.click()
  await expect(light).toBeVisible()
  await expect(light).toHaveCSS('animation-name', 'urgency-pulse')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(light).toHaveCSS('animation-name', 'none')
  await ticket.click()
  await status.selectOption({ label: '待验收' })
  await save.click()
  await expect(light).toBeVisible()
  await ticket.click()
  await status.selectOption({ label: '已驳回' })
  await save.click()
  await expect(ticket).toContainText('已驳回')
  await expect(light).toHaveCount(0)
  await ticket.click()
  await page.getByRole('button', { name: '归档', exact: true }).click()
  await expect(ticket).toHaveCount(0)
  await page
    .getByRole('region', { name: '林禾的需求清单' })
    .getByRole('button', { name: /确认新版首页文案/ })
    .click()
  await expect(page.getByLabel('紧急需求', { exact: true })).toBeDisabled()
})

test('配色和吉良吉影主题可跨启动保存，迷你窗口直接进入空间管理', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const themes = page.getByRole('radio')
  await expect(themes).toHaveCount(11)
  for (const name of ['赤陶', '琥珀金', '山茶粉', '孔雀青', '石墨灰', '吉良吉影']) {
    const choice = page.getByRole('radio', { name: new RegExp(name) })
    await choice.check()
    await expect(choice).toBeChecked()
  }
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'kira')
  await expect(page.getByRole('heading', { name: '团队需求池' })).toBeVisible()
  const art = page.locator('.board-art')
  for (const [width, height] of [
    [1100, 760],
    [360, 600],
    [410, 600],
  ]) {
    await page.setViewportSize({ width, height })
    await art.evaluate((img: HTMLImageElement) => img.decode())
    const naturalRatio = await art.evaluate(
      (img: HTMLImageElement) => img.naturalWidth / img.naturalHeight,
    )
    const banner = (await page.locator('.board-page .intro').boundingBox())!
    const picture = (await art.boundingBox())!
    expect(Math.abs(picture.width / picture.height - naturalRatio)).toBeLessThan(0.02)
    expect(Math.abs(picture.height - banner.height)).toBeLessThan(1)
    expect(Math.abs(picture.width - banner.width)).toBeLessThan(1)
    const add = page.getByRole('button', { name: '新建需求', exact: true })
    const button = (await add.boundingBox())!
    const search = (await page.locator('.search').boundingBox())!
    expect(button.y).toBeGreaterThanOrEqual(banner.y + banner.height)
    expect(button.y).toBe(search.y)
    expect(button.x + button.width).toBeLessThanOrEqual(search.x)
    expect(search.x + search.width).toBeLessThanOrEqual(width)
    await add.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('button', { name: '关闭', exact: true }).click()
  }
  const second = await page.locator('.group').nth(1).boundingBox()
  expect(second!.y + second!.height).toBeLessThanOrEqual(600)
  await page.getByRole('button', { name: '空间管理', exact: true }).click()
  await expect(page.getByRole('heading', { name: '空间管理' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('本机体验空间没有团队邀请码。', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: '返回工作台' }).click()
  await expect(page.getByRole('heading', { name: '团队需求池' })).toBeVisible()
})

for (const theme of [
  { id: 'weather', label: /JOJO 第六部特别版.*天气预报/, asset: /weather-report/ },
  { id: 'elizabeth', label: /银魂特别版.*伊丽莎白.*腿毛当班/, asset: /elizabeth/ },
]) {
  test(theme.id + ' 特别版可保存，完整和迷你窗口显示完整插画', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: '设置', exact: true }).click()
    const choice = page.getByRole('radio', { name: theme.label })
    await choice.check()
    await expect(choice).toBeChecked()
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.id)
    const art = page.locator('.board-art')
    await expect(art).toHaveAttribute('src', theme.asset)
    await art.evaluate((img: HTMLImageElement) => img.decode())
    for (const width of [1100, 410, 360]) {
      await page.setViewportSize({ width, height: 600 })
      const banner = (await art.boundingBox())!
      expect(banner.width / banner.height).toBeCloseTo(3, 1)
      const frame = (await page.locator('.illustrated-banner').boundingBox())!
      expect(frame.height).toBeCloseTo(banner.height, 0)
      expect(frame.width).toBeCloseTo(banner.width, 0)
      const heading = (await page.getByRole('heading', { name: '团队需求池' }).boundingBox())!
      expect(heading.y).toBeGreaterThanOrEqual(banner.y)
      expect(heading.y + heading.height).toBeLessThanOrEqual(banner.y + banner.height)
      const second = (await page.locator('.group').nth(1).boundingBox())!
      if (width <= 410) expect(second.y + second.height).toBeLessThanOrEqual(600)
    }
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await page.getByRole('radio', { name: '鼠尾草绿' }).check()
    await page.getByRole('button', { name: '返回工作台' }).click()
    await expect(art).toHaveCount(0)
  })
}

test('从处理人清单改派后同步移动，团队数量和未指派需求保持准确', async ({ page }) => {
  await page.goto('/')
  const ticket = (person: string) =>
    page
      .getByRole('region', { name: person + '的需求清单' })
      .getByRole('button', { name: /整理下周例会/ })
  await expect(page.getByLabel('分组方式')).toHaveValue('member')
  await expect(page.locator('.board-heading')).toContainText('5 项需求')
  await expect(ticket('林禾')).toBeVisible()
  await expect(ticket('陈予')).toContainText('提出人 · 林禾')
  await ticket('陈予').click()
  const assignee = (name: string) => page.getByRole('checkbox', { name, exact: true })
  const save = page.getByRole('button', { name: '保存需求' })
  await assignee('陈予').uncheck()
  await assignee('徐舟').check()
  await save.click()
  await expect(ticket('陈予')).toHaveCount(0)
  await expect(ticket('徐舟')).toBeVisible()
  await ticket('林禾').click()
  await assignee('徐舟').uncheck()
  await save.click()
  await expect(ticket('徐舟')).toHaveCount(0)
  await expect(ticket('林禾')).toContainText('待指派')
  await expect(page.locator('.board-heading')).toContainText('5 项需求')
})

test('工作台和空间管理共享拖动顺序，自己固定第一，重新打开仍然保留', async ({ page }) => {
  await page.goto('/')
  const names = page.locator('.group-head h2')
  const grip = (name: string) => page.getByRole('button', { name: '调整' + name + '的位置' })
  await expect(names).toHaveText(['林禾', '陈予', '徐舟'])
  await expect(grip('林禾')).toHaveCount(0)
  await grip('陈予').dragTo(page.locator('.group').first())
  await expect(names).toHaveText(['林禾', '陈予', '徐舟'])
  await grip('徐舟').dragTo(grip('陈予'))
  await expect(names).toHaveText(['林禾', '徐舟', '陈予'])
  await page.reload()
  await expect(names).toHaveText(['林禾', '徐舟', '陈予'])
  await page.setViewportSize({ width: 410, height: 600 })
  await page.getByRole('button', { name: '空间管理', exact: true }).click()
  await expect(page.locator('.member-line b')).toHaveText(['林禾', '徐舟', '陈予'])
  await grip('陈予').dragTo(grip('徐舟'))
  await page.getByRole('button', { name: '返回工作台' }).click()
  await expect(names).toHaveText(['林禾', '陈予', '徐舟'])
  await grip('徐舟').press('ArrowUp')
  await expect(names).toHaveText(['林禾', '徐舟', '陈予'])
})

test('勾选两位同事、重新打开并移除一人，所有清单引用同一私密需求', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '新建需求' }).click()
  await page.getByLabel('需求标题').fill('共同校稿')
  const pick = (name: string) => page.getByRole('checkbox', { name, exact: true })
  await pick('陈予').check()
  await pick('徐舟').check()
  await page.getByLabel('仅提出人和当前处理人可见').check()
  await page.getByRole('button', { name: '保存需求' }).click()
  const entries = page.getByRole('button', { name: /共同校稿/ })
  await expect(entries).toHaveCount(3)
  await expect(page.locator('.board-heading')).toContainText('6 项需求')
  await page.reload()
  await page.getByLabel('筛选处理人').selectOption('xu')
  await page
    .getByRole('region', { name: '徐舟的需求清单' })
    .getByRole('button', { name: /共同校稿/ })
    .click()
  await expect(pick('陈予')).toBeChecked()
  await expect(pick('徐舟')).toBeChecked()
  await pick('徐舟').uncheck()
  await page.getByRole('button', { name: '保存需求' }).click()
  await expect(entries).toHaveCount(0)
  await page.getByLabel('筛选处理人').selectOption('')
  await expect(entries).toHaveCount(2)
  await entries.first().click()
  await expect(page.getByText('处理人改为陈予', { exact: true })).toBeVisible()
})

test('绿灯覆盖两处清单的红灯，查看新讨论后恢复', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '团队需求池' })).toBeVisible()
  await page.evaluate(() => {
    const key = 'teamdesk:demo:v1'
    const board = JSON.parse(localStorage.getItem(key)!)
    const row = board.requests.find((item: { id: string }) => item.id === 'sample-2')
    row.is_urgent = true
    board.activity_revision = 1
    board.comments.push({
      id: 'green-test', workspace_id: row.workspace_id, request_id: row.id, author_id: 'chen',
      author_name: '陈予', created_at: new Date().toISOString(), body: '请看这一条意见',
      unread: true, activity_revision: 1,
    })
    localStorage.setItem(key, JSON.stringify(board))
  })
  await page.reload()
  const cards = page.getByRole('button', { name: /确认新版首页文案/ })
  await expect(cards.getByLabel('有未读讨论')).toHaveCount(2)
  await expect(cards.getByLabel('指派给我的紧急需求')).toHaveCount(0)
  await cards.first().click()
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(cards.getByLabel('有未读讨论')).toHaveCount(2)
  await cards.first().click()
  await page.getByRole('button', { name: /查看未读讨论/ }).click()
  await expect(page.getByText('请看这一条意见')).toBeInViewport()
  await expect(page.getByRole('button', { name: /查看未读讨论/ })).toHaveCount(0)
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(cards.getByLabel('有未读讨论')).toHaveCount(0)
  await expect(cards.getByLabel('指派给我的紧急需求')).toHaveCount(2)
  await page.reload()
  await expect(cards.getByLabel('指派给我的紧急需求')).toHaveCount(2)
})
