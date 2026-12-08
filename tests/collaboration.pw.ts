import { test, expect } from '@playwright/test'

test('讨论、日期、附件、筛选和成员进出', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '新建需求', exact: true }).click()
  await page.getByLabel('需求标题').fill('补充合同扫描件')
  await page.getByLabel('截止日期').fill('2020-01-02')
  await page.getByRole('button', { name: '保存需求' }).click()
  const ticket = page.getByRole('button', { name: /补充合同扫描件/ })
  await expect(ticket).toContainText('提交')
  await expect(ticket).toContainText('截止')
  await expect(ticket.getByText('逾期')).toBeVisible()
  await expect(ticket.getByRole('img', { name: '指派给我的紧急需求' })).toHaveCount(0)
  await ticket.click()
  await page.getByLabel('备注').fill('先看扫描件，再决定是否改描述。')
  await page.getByRole('button', { name: '发表备注' }).click()
  await expect(page.getByText('先看扫描件，再决定是否改描述。')).toBeVisible()
  await page.getByLabel('添加附件').setInputFiles({
    name: '说明.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('合同说明'),
  })
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '下载 说明.txt' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('说明.txt')
  await page.getByRole('combobox', { name: '状态', exact: true }).selectOption({ label: '待验收' })
  await page.getByRole('button', { name: '保存需求' }).click()
  await ticket.click()
  await expect(page.getByText('状态改为待验收')).toBeVisible()
  await expect(page.getByText('更早的修改没有留存')).toHaveCount(0)
  await page.getByRole('button', { name: '关闭', exact: true }).click()

  await page.getByLabel('筛选状态').selectOption({ label: '待讨论' })
  await expect(page.getByRole('button', { name: /确认新版首页文案/ })).toHaveCount(2)
  await expect(page.getByRole('button', { name: /整理下周例会/ })).toHaveCount(0)
  await page.getByLabel('筛选状态').selectOption({ label: '全部状态' })
  await page.getByLabel('分组方式').selectOption({ label: '处理人' })
  await expect(page.getByRole('heading', { name: '待指派' })).toBeVisible()
  await page.getByLabel('分组方式').selectOption({ label: '状态' })
  await expect(page.getByRole('heading', { name: '待处理', exact: true })).toBeVisible()
  await page.getByLabel('分组方式').selectOption({ label: '提出人' })

  await page.setViewportSize({ width: 410, height: 640 })
  await page.getByRole('button', { name: '筛选需求' }).click()
  await expect(page.getByRole('checkbox', { name: '仅紧急' })).toBeVisible()
  await page.getByRole('button', { name: '完成筛选', exact: true }).click()
  await page.setViewportSize({ width: 1100, height: 760 })

  await page.getByRole('button', { name: '空间管理', exact: true }).click()
  await expect(page.getByText('不会删除需求')).toBeVisible()
  await page.getByRole('button', { name: '离开这个空间' }).click()
  await expect(page.getByRole('alert')).toContainText('所有权')
  await page.getByRole('button', { name: '移出徐舟' }).click()
  await page.getByRole('button', { name: '确认移出' }).click()
  await expect(page.getByRole('status').last()).toContainText('需求仍在空间中')
  await page.getByRole('button', { name: '返回工作台' }).click()
  await expect(page.getByRole('button', { name: /补充客户访谈问题/ })).toContainText('已离开')
  await page.getByRole('button', { name: '空间管理', exact: true }).click()
  await page.getByRole('button', { name: '把所有权移交给陈予' }).click()
  await page.getByRole('button', { name: '确认移交' }).click()
  await page.getByRole('button', { name: '离开这个空间' }).click()
  await expect(page.getByRole('heading', { name: '已离开空间' })).toBeVisible()
  await expect(page.getByText('不会被删除')).toBeVisible()
})
