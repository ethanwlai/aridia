import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

function debugAgentLogPlugin() {
  const logFile = path.resolve(__dirname, 'debug-f391a9.log')
  return {
    name: 'debug-agent-log',
    configureServer(server) {
      server.middlewares.use('/__debug_agent_log', (req, res, next) => {
        if (req.method !== 'POST') return next()
        let raw = ''
        req.on('data', (chunk) => { raw += chunk })
        req.on('end', () => {
          try {
            const line = raw.trim() ? raw.trim() : '{}'
            fs.appendFileSync(logFile, line + '\n', 'utf8')
            res.statusCode = 204
            res.end()
          } catch (err) {
            res.statusCode = 500
            res.end(String(err))
          }
        })
      })
    },
  }
}

function weatherProxyPlugin() {
  const attach = (env) => (req, res, next) => {
    const url = new URL(req.url || '/', 'http://localhost')
    if (url.pathname !== '/api/weather') return next()
    if (req.method !== 'GET') {
      res.statusCode = 405
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'Method not allowed' }))
      return
    }
    const lat = Number(url.searchParams.get('lat'))
    const lon = Number(url.searchParams.get('lon'))
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      res.statusCode = 400
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'Invalid coordinates' }))
      return
    }
    const key = env.OPENWEATHER_API_KEY
    if (!key) {
      res.statusCode = 503
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'Weather is not configured' }))
      return
    }
    const upstream = new URL('https://api.openweathermap.org/data/3.0/onecall')
    upstream.searchParams.set('lat', String(lat))
    upstream.searchParams.set('lon', String(lon))
    upstream.searchParams.set('exclude', 'minutely,hourly,alerts')
    upstream.searchParams.set('units', 'imperial')
    upstream.searchParams.set('appid', key)
    fetch(upstream)
      .then(async (response) => {
        const body = await response.text()
        res.statusCode = response.status
        res.setHeader('Content-Type', 'application/json')
        res.end(body)
      })
      .catch(() => {
        res.statusCode = 502
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'Weather request failed' }))
      })
  }

  return {
    name: 'weather-proxy',
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.envDir, '')
      server.middlewares.use(attach(env))
    },
    configurePreviewServer(server) {
      const env = loadEnv(server.config.mode, server.config.envDir, '')
      server.middlewares.use(attach(env))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), debugAgentLogPlugin(), weatherProxyPlugin()],
})
