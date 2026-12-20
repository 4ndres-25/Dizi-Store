import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { adminPlugin } from './admin/adminPlugin'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), adminPlugin()],
  server: {
    allowedHosts: true,
  },
})
