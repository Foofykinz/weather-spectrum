import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'

// Which build is running (src/ops/diagnostics.js, the admin page's Diagnostics): the commit
// Cloudflare Pages or CI built, else the local checkout's.
const commit = process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || (() => {
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return ''
  }
})()
const BUILD = { id: commit ? commit.slice(0, 7) : 'unknown', time: new Date().toISOString(), branch: process.env.CF_PAGES_BRANCH || '' }

export default defineConfig({
  plugins: [react()],
  define: { __WS_BUILD__: JSON.stringify(BUILD) },
  // The development server only: packages that are first imported late (bz2: the radar decoder,
  // loaded with a radar layer) are bundled at startup, so a fresh server never reloads the page
  // the first time one is used (seen in CI, which starts with no cache).
  optimizeDeps: { include: ['bz2'] },
})
