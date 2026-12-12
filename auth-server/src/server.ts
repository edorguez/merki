import 'dotenv/config'
import { serve } from '@hono/node-server'
import { auth, pool, validateProductionEnv } from './auth-config.js'
import { createApp } from './app.js'

validateProductionEnv()

const app = createApp({ auth, pool })
const port = Number.parseInt(process.env.PORT || '3001', 10)

const server = serve({ fetch: app.fetch, port })

console.log(`Auth server running on http://localhost:${port}`)

let shuttingDown = false
const shutdown = (signal: string) => {
  if (shuttingDown) {
    return
  }
  shuttingDown = true
  console.log(`Received ${signal}, shutting down auth server...`)

  const forceExitTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out after 10s, forcing exit.')
    process.exit(1)
  }, 10_000)
  forceExitTimer.unref()

  if ('closeIdleConnections' in server && typeof server.closeIdleConnections === 'function') {
    server.closeIdleConnections()
  }

  server.close(async (err) => {
    let exitCode = 0
    if (err) {
      console.error('Error closing HTTP server:', err)
      exitCode = 1
    }
    try {
      await pool.end()
    } catch (poolErr) {
      console.error('Error closing PG pool:', poolErr)
      exitCode = 1
    }
    clearTimeout(forceExitTimer)
    process.exit(exitCode)
  })
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
