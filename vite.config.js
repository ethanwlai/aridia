import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { handleWeatherApi } from './api/_lib/weather.mjs'

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0].trim()
  return req.socket?.remoteAddress || ''
}

function applyEnv(env) {
  if (env.OPENWEATHER_API_KEY && !process.env.OPENWEATHER_API_KEY) {
    process.env.OPENWEATHER_API_KEY = env.OPENWEATHER_API_KEY
  }
  if (env.ALLOWED_ORIGINS && !process.env.ALLOWED_ORIGINS) {
    process.env.ALLOWED_ORIGINS = env.ALLOWED_ORIGINS
  }
}

function weatherProxyPlugin() {
  const attach = (env) => async (req, res, next) => {
    const url = new URL(req.url || '/', 'http://localhost')
    if (url.pathname !== '/api/weather' && url.pathname !== '/api/geocode') return next()
    applyEnv(env)
    const result = await handleWeatherApi(
      url,
      req.method,
      req.headers,
      clientIp(req),
      env.OPENWEATHER_API_KEY || process.env.OPENWEATHER_API_KEY,
    )
    res.statusCode = result.status
    for (const [key, value] of Object.entries(result.headers || {})) {
      if (value != null) res.setHeader(key, value)
    }
    if (result.body == null || result.status === 204) {
      res.end()
      return
    }
    res.end(typeof result.body === 'string' ? result.body : JSON.stringify(result.body))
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
  plugins: [react(), weatherProxyPlugin()],
})
