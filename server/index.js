import express from 'express'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { loadEnvFile } from 'node:process'
import { createApp } from './app.js'
import { geminiConfig } from './assistant.js'
import { createStore } from './storage.js'

const root = resolve(import.meta.dirname, '..')
const envFile = join(root, '.env')
if (existsSync(envFile)) loadEnvFile(envFile)

const dev = process.argv.includes('--dev')
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 5174)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a whole number from 1 to 65535.')

const store = await createStore(resolve(root, process.env.LAB_DATA_DIR || 'data-local'))
const app = createApp({ store, gemini: geminiConfig(), powerBiEmbedUrl: process.env.POWER_BI_EMBED_URL })
const server = createServer(app)

if (dev) {
  const { createServer: createViteServer } = await import('vite')
  const vite = await createViteServer({ root, server: { middlewareMode: true, hmr: { server } }, appType: 'spa' })
  app.use(vite.middlewares)
} else {
  const dist = join(root, 'dist')
  if (!existsSync(join(dist, 'index.html'))) throw new Error('Run npm run build before starting production mode.')
  app.use(express.static(dist))
  app.get('/', (_request, response) => response.sendFile(join(dist, 'index.html')))
}

server.listen(port, host, () => console.log('Cash Flow Lab ready at http://' + host + ':' + port))
