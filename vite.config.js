import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Read base path from env (set VITE_BASE_PATH in Vercel or locally)
const basePath = process.env.VITE_BASE_PATH || '/'

// https://vite.dev/config/
export default defineConfig({
  base: basePath,
  plugins: [react()],
})
