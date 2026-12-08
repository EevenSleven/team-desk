import { ref } from 'vue'
import morioh from './assets/morioh.jpg'
import weatherReport from './assets/weather-report.jpg'
import elizabeth from './assets/elizabeth.jpg'

export const themes = {
  sage: '鼠尾草绿',
  ocean: '海蓝',
  iris: '鸢尾紫',
  clay: '赤陶',
  amber: '琥珀金',
  rose: '山茶粉',
  teal: '孔雀青',
  slate: '石墨灰',
  kira: '吉良吉影 · 静谧杜王町',
  weather: '天气预报 · 风暴之眼',
  elizabeth: '伊丽莎白 · 腿毛当班',
} as const
export type Theme = keyof typeof themes
export const illustratedThemes: Partial<Record<Theme, { edition: string; banner: string }>> = {
  kira: { edition: 'JOJO 第四部特别版', banner: morioh },
  weather: { edition: 'JOJO 第六部特别版', banner: weatherReport },
  elizabeth: { edition: '银魂特别版', banner: elizabeth },
}
const key = 'teamdesk:theme'
const stored = localStorage.getItem(key)
export const theme = ref<Theme>(
  stored && Object.hasOwn(themes, stored) ? (stored as Theme) : 'sage',
)
document.documentElement.dataset.theme = theme.value

export function setTheme(next: Theme) {
  theme.value = next
  document.documentElement.dataset.theme = next
  localStorage.setItem(key, next)
}
