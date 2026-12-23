import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'
import { createReadStream, existsSync } from 'node:fs'
import { join, normalize, resolve, sep } from 'node:path'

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

// Animation Corner's historical archive (lightning, radar hail): on the development and
// preview servers only, /archive/* is served from the local archive folder that
// scripts/animation/*.mjs write (the same key layout as the R2 bucket it will be published to;
// production reads VITE_ARCHIVE_URL). Never part of the built site.
const ARCHIVE_DIR = resolve(process.env.WS_ARCHIVE_DIR || 'archive')
function localArchive() {
  const serve = (req, res, next) => {
    if (!req.url?.startsWith('/archive/')) return next()
    const rel = decodeURIComponent(req.url.slice('/archive/'.length).split('?')[0])
    const file = normalize(join(ARCHIVE_DIR, rel))
    if (!file.startsWith(ARCHIVE_DIR + sep) || !/\.(json|wsgrid\.gz)$/.test(file) || !existsSync(file)) {
      res.statusCode = 404
      return res.end('Not in the local archive')
    }
    res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'application/octet-stream')
    res.setHeader('Cache-Control', 'no-cache')
    createReadStream(file).pipe(res)
  }
  return { name: 'ws-local-archive', configureServer: (s) => { s.middlewares.use(serve) }, configurePreviewServer: (s) => { s.middlewares.use(serve) } }
}

export default defineConfig({
  plugins: [react(), localArchive()],
  define: { __WS_BUILD__: JSON.stringify(BUILD) },
  // The development server only: packages that are first imported late (bz2: the radar decoder,
  // loaded with a radar layer) are bundled at startup, so a fresh server never reloads the page
  // the first time one is used (seen in CI, which starts with no cache).
  optimizeDeps: { include: ['bz2'] },
})
