interface Size {
  width: number
  height: number
}
interface Point {
  x: number
  y: number
}
export interface WorkArea {
  position: Point
  size: Size
}

export const miniSize = { width: 410, height: 600 }

export function fitWindow(requested: Size, area: WorkArea, frame: Size, scale: number): Size {
  return {
    width: Math.min(
      requested.width,
      Math.max(1, Math.floor((area.size.width - frame.width) / scale)),
    ),
    height: Math.min(
      requested.height,
      Math.max(1, Math.floor((area.size.height - frame.height) / scale)),
    ),
  }
}

export function windowPosition(area: WorkArea, outer: Size, scale: number, mini: boolean): Point {
  const horizontal = Math.max(0, area.size.width - outer.width)
  const vertical = Math.max(0, area.size.height - outer.height)
  return {
    x: area.position.x + Math.round(mini ? Math.max(0, horizontal - 16 * scale) : horizontal / 2),
    y: area.position.y + Math.round(mini ? Math.min(40 * scale, vertical / 2) : vertical / 2),
  }
}
