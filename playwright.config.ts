import { defineConfig } from '@playwright/test'
const preset = process.env.TEAMDESK_TEST_PRESET === '1'
export default defineConfig({
  testDir: './tests',
  testMatch: preset ? '**/email-entry.pw.ts' : '**/*.pw.ts',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:1420', channel: 'chrome', locale: 'zh-CN' },
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:1420',
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: preset ? 'http://127.0.0.1:54321' : '',
      VITE_SUPABASE_PUBLISHABLE_KEY: preset ? 'sb_publishable_browser_fixture' : '',
      VITE_TEAMDESK_LOGIN_METHOD: 'otp'
    }
  },
})
