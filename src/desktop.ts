import { getVersion } from '@tauri-apps/api/app'
import { invoke, isTauri } from '@tauri-apps/api/core'
import {
  currentMonitor,
  getCurrentWindow,
  LogicalSize,
  PhysicalPosition,
  primaryMonitor,
} from '@tauri-apps/api/window'
import { fitWindow, miniSize, windowPosition } from './window-layout'
import * as autostart from '@tauri-apps/plugin-autostart'
import * as notification from '@tauri-apps/plugin-notification'
import { ref } from 'vue'
import { version as buildVersion } from '../src-tauri/tauri.conf.json'
export const native = isTauri()
export const appVersion = ref(buildVersion)
export const mini = ref(false)
export const pinned = ref(false)
export const launchAtLogin = ref(false)
export const shortcut = ref(false)
export const notifyEnabled = ref(localStorage.getItem('teamdesk:notify') === 'yes')
export const activityEnabled = ref(localStorage.getItem('teamdesk:activity') !== 'off')
export function toggleActivity() {
  activityEnabled.value = !activityEnabled.value
  localStorage.setItem('teamdesk:activity', activityEnabled.value ? 'on' : 'off')
}
export function signalActivities(count: number) {
  if (native && activityEnabled.value && count > 0)
    void invoke('signal_activity', { count }).catch((error) => console.warn('活动提醒失败', error))
}
let resizing = false
let normalSize = new LogicalSize(1100, 760)
export async function loadDesktop() {
  if (!native) return
  appVersion.value = await getVersion().catch(() => buildVersion)
  shortcut.value = await invoke<boolean>('shortcut_ready')
  launchAtLogin.value = await autostart.isEnabled()
  pinned.value = await getCurrentWindow().isAlwaysOnTop()
}
export async function toggleMini() {
  if (resizing) return
  resizing = true
  try {
    const win = getCurrentWindow()
    const monitor = (await currentMonitor()) ?? (await primaryMonitor())
    if (!monitor) throw Error('无法识别当前屏幕，请重试。')
    if (await win.isMaximized()) await win.unmaximize()
    const [inner, outer, scale] = await Promise.all([
      win.innerSize(),
      win.outerSize(),
      win.scaleFactor(),
    ])
    const enter = !mini.value
    const fullSize = enter ? inner.toLogical(scale) : normalSize
    const frame = { width: outer.width - inner.width, height: outer.height - inner.height }
    const target = fitWindow(
      enter ? miniSize : fullSize,
      monitor.workArea,
      frame,
      monitor.scaleFactor,
    )
    await win.setSize(new LogicalSize(target.width, target.height))
    normalSize = fullSize
    mini.value = enter
    const position = windowPosition(
      monitor.workArea,
      await win.outerSize(),
      monitor.scaleFactor,
      enter,
    )
    await win.setPosition(new PhysicalPosition(position.x, position.y))
  } finally {
    resizing = false
  }
}
export async function togglePin() {
  await getCurrentWindow().setAlwaysOnTop(!pinned.value)
  pinned.value = !pinned.value
}
export async function toggleLaunch() {
  if (await autostart.isEnabled()) await autostart.disable()
  else await autostart.enable()
  launchAtLogin.value = await autostart.isEnabled()
}
export async function toggleNotify() {
  if (
    !notifyEnabled.value &&
    !(await notification.isPermissionGranted()) &&
    (await notification.requestPermission()) !== 'granted'
  )
    throw Error('请在系统设置中允许 TeamDesk 发送通知')
  notifyEnabled.value = !notifyEnabled.value
  localStorage.setItem('teamdesk:notify', notifyEnabled.value ? 'yes' : 'no')
}
export function announce(body: string) {
  if (native && notifyEnabled.value) notification.sendNotification({ title: 'TeamDesk', body })
}
