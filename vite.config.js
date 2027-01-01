import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { handleWeatherApi } from './api/_lib/weather.mjs'
import { missingProductionEnv } from './scripts/production-env.mjs'
import appConfig from './app.config.json' with { type: 'json' }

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

function productionEnvPlugin() {
  return {
    name: 'aridia-production-env',
    apply: 'build',
    configResolved(config) {
      if (config.mode !== 'production') return
      const env = { ...loadEnv(config.mode, config.envDir, ''), ...process.env }
      const missing = missingProductionEnv(env)
      if (missing.length) {
        throw new Error(`Production build stopped. Missing required settings: ${missing.join(', ')}`)
      }
    },
  }
}

function siteUrlFromEnv(env) {
  return String(env.VITE_SITE_URL || appConfig.siteUrl || '').replace(/\/+$/, '')
}

function siteMetadataPlugin() {
  return {
    name: 'aridia-site-metadata',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const env = { ...loadEnv(ctx.server?.config.mode || 'production', process.cwd(), ''), ...process.env }
        const siteUrl = siteUrlFromEnv(env)
        if (!siteUrl) return html
        return html.replaceAll('https://aridia.vercel.app', siteUrl)
      },
    },
    generateBundle() {
      const env = { ...loadEnv('production', process.cwd(), ''), ...process.env }
      const siteUrl = siteUrlFromEnv(env)
      if (!siteUrl || siteUrl === 'https://aridia.vercel.app') return
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\nDisallow: /login\nDisallow: /signup\nDisallow: /account\nDisallow: /settings\nDisallow: /forgot-password\nDisallow: /reset-password\nDisallow: /auth/\n\nSitemap: ${siteUrl}/sitemap.xml\n`,
      })
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl}/</loc></url>\n  <url><loc>${siteUrl}/privacy</loc></url>\n  <url><loc>${siteUrl}/terms</loc></url>\n  <url><loc>${siteUrl}/support</loc></url>\n  <url><loc>${siteUrl}/delete-account</loc></url>\n</urlset>\n`,
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), weatherProxyPlugin(), productionEnvPlugin(), siteMetadataPlugin()],
})
