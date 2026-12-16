import { mockIPC, mockWindows } from '@tauri-apps/api/mocks'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { version } from '../package.json'

beforeEach(() => {
  vi.stubGlobal('window', {})
  vi.stubGlobal('localStorage', { getItem: () => null })
  vi.stubGlobal('isTauri', true)
  mockWindows('main')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('桌面端显示正在运行的应用版本', async () => {
  mockIPC((cmd) => (cmd === 'plugin:app|version' ? '1.2.3-beta.1' : false))
  const { appVersion, loadDesktop } = await import('../src/desktop')
  await loadDesktop()
  expect(appVersion.value).toBe('1.2.3-beta.1')
})

it('无法读取系统版本时使用打包版本，仍载入其他桌面设置', async () => {
  mockIPC((cmd) => {
    if (cmd === 'plugin:app|version') throw new Error('unavailable')
    return cmd === 'shortcut_ready'
  })
  const { appVersion, loadDesktop, shortcut } = await import('../src/desktop')
  await loadDesktop()
  expect(appVersion.value).toBe(version)
  expect(shortcut.value).toBe(true)
})
