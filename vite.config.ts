import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { validateConnection } from './src/connection'
export default defineConfig(({ mode }) => {
  const settings = loadEnv(mode, '.', 'VITE_SUPABASE_')
  if (settings.VITE_SUPABASE_URL || settings.VITE_SUPABASE_PUBLISHABLE_KEY) {
    validateConnection(
      settings.VITE_SUPABASE_URL ?? '',
      settings.VITE_SUPABASE_PUBLISHABLE_KEY ?? '',
    )
  }
  return {
    plugins: [vue()],
    server: { host: '127.0.0.1', port: 1420, strictPort: true },
  }
})
