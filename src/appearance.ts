import { ref } from 'vue'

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
} as const
export type Theme = keyof typeof themes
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
