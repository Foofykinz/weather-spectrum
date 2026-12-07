import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // The development server only: packages that are first imported late (bz2: the radar decoder,
  // loaded with a radar layer) are bundled at startup, so a fresh server never reloads the page
  // the first time one is used (seen in CI, which starts with no cache).
  optimizeDeps: { include: ['bz2'] },
})
