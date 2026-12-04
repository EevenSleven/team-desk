import { expect, it } from 'vitest'
import { fitWindow, miniSize, windowPosition } from '../src/window-layout'

it('在负坐标的高分屏右侧停靠，恢复时在同一工作区居中', () => {
  const area = { position: { x: -2560, y: 52 }, size: { width: 2560, height: 1480 } }
  const frame = { width: 0, height: 52 }
  expect(fitWindow(miniSize, area, frame, 2)).toEqual(miniSize)
  expect(windowPosition(area, { width: 820, height: 1252 }, 2, true)).toEqual({ x: -852, y: 132 })
  expect(windowPosition(area, { width: 2000, height: 1252 }, 2, false)).toEqual({
    x: -2280,
    y: 166,
  })
})
it('缩放的 Windows 工作区容纳完整窗口并留出边框与任务栏', () => {
  expect(
    fitWindow(
      { width: 1100, height: 760 },
      { position: { x: 0, y: 0 }, size: { width: 1366, height: 916 } },
      { width: 16, height: 46 },
      1.25,
    ),
  ).toEqual({ width: 1080, height: 696 })
})
