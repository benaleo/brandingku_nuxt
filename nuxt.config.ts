// https://nuxt.com/docs/api/configuration/nuxt-config
import tailwindcss from '@tailwindcss/vite'
// NuxtHub works only with Cloudflare Nitro presets. Guard its usage for non-Cloudflare builds.
const isCloudflarePreset = ['cloudflare_pages', 'cloudflare_module', 'cloudflare_durable'].includes(process.env.NITRO_PRESET || '')
export default defineNuxtConfig({
  compatibilityDate: '2026-02-22',
  devtools: {
    enabled: false
  },
  css: ['~/assets/css/tailwind.css'],
  // server sourcemaps push the Cloudflare bundle past the build machine's default Node heap
  sourcemap: { server: false, client: false },

  vite: {
    plugins: [
      tailwindcss() as any,
    ],
  },

  components: {
    dirs: [
      {
        path: '~/components',
        ignore: ['ui/**'],
      },
    ]
  },

  modules: [
    'shadcn-nuxt',
    '@nuxtjs/color-mode',
    '@nuxt/image',
    '@nuxt/icon',
    '@nuxtjs/apollo',
    '@nuxtjs/i18n',
    // Only include NuxtHub when deploying to Cloudflare-compatible presets.
    ...(isCloudflarePreset ? ['@nuxthub/core'] as const : []),
    (_options, nuxt) => {
      nuxt.hook('components:dirs', (dirs) => {
        for (const dir of dirs) {
          if (typeof dir === 'object' && 'path' in dir && typeof dir.path === 'string' && dir.path.includes('/components/ui')) {
            dir.extensions = ['vue']
          }
        }
      })
    },
  ],

  i18n: {
    defaultLocale: 'id',
    strategy: 'no_prefix',
    lazy: true,
    langDir: 'locales',
    locales: [
      {
        code: 'id',
        language: 'id-ID',
        name: 'Bahasa Indonesia',
        files: ['app/id.json', 'console/id.json'],
      },
      {
        code: 'en',
        language: 'en-US',
        name: 'English',
        files: ['app/en.json', 'console/en.json'],
      },
    ],
    // everyone starts in Indonesian; plugins/language.ts restores a visitor's own choice
    detectBrowserLanguage: false,
  },

  routeRules: {
    // the admin console is private: keep it out of search results and render it client-side only
    '/api/**': { headers: { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' } },
    // fingerprinted build output never changes under the same url
    '/_nuxt/**': { headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
    // personal or transactional pages must never sit in a shared cache (public pages: server/middleware/zz-page-cache.ts)
    '/cart': { headers: { 'Cache-Control': 'private, no-store' } },
    '/checkout': { headers: { 'Cache-Control': 'private, no-store' } },
    '/wishlist': { headers: { 'Cache-Control': 'private, no-store' } },
    '/notifications': { headers: { 'Cache-Control': 'private, no-store' } },
    '/orders/**': { headers: { 'Cache-Control': 'private, no-store' } },
    '/profile/**': { headers: { 'Cache-Control': 'private, no-store' } },
    '/invoice/**': { headers: { 'Cache-Control': 'private, no-store' } },
    '/balasan/**': { headers: { 'Cache-Control': 'private, no-store' } },
    '/console/**': { ssr: false, headers: { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'private, no-store' } },
    '/images/**': { headers: { 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' } },
  },

  nitro: {
    preset: process.env.NITRO_PRESET || 'node-server',
    cloudflare: {
      deployConfig: true,
      nodeCompat: true
    }
  },

  apollo: {
    clients: {
      default: {
        // Route all GraphQL requests through our server proxy to handle auth/cookies and avoid CORS
        httpEndpoint: '/api/gql'
      }
    },
  },
  
  shadcn: {
    /**
     * Prefix for all the imported component
     */
    prefix: 'Ui',
    /**
     * Directory that the component lives in.
     * @default "./components/ui"
     */
    componentDir: './components/ui'
  },
  colorMode: {
    // dark theme is not supported: the .dark tokens are partial and classSuffix is '-mode', so the
    // class Tailwind expects (.dark) is never set. Pinned to light so no half-dark page can appear.
    preference: 'light',
    fallback: 'light', // fallback value if not system preference found
    hid: 'nuxt-color-mode-script',
    globalName: '__NUXT_COLOR_MODE__',
    componentName: 'ColorScheme',
    classPrefix: '',
    classSuffix: '-mode',
    storage: 'localStorage', // or 'sessionStorage' or 'cookie'
    storageKey: 'nuxt-color-mode'
  },
  runtimeConfig: {
    apiSecret: '',
    // NUXT_HTTP_ONLY_SESSION=true keeps the login token in an HttpOnly cookie and out of browser JS
    httpOnlySession: false,
    public: {
      BASE_URL: process.env.NUXT_PUBLIC_BASE_URL || '',
      API_URL: process.env.NUXT_PUBLIC_API_URL || '',
      // optional origin that proxies only /media to the API (e.g. a Cloudflare-cached domain); empty = use API_URL
      mediaUrl: process.env.NUXT_PUBLIC_MEDIA_URL || '',
      STORAGE_URL: process.env.NUXT_PUBLIC_STORAGE_URL || '',
      graphqlPath: process.env.NUXT_PUBLIC_GRAPHQL_PATH || '/query',
      // public by design (Snap client key); the Midtrans server key lives only in brandingku_go
      midtransClientKey: process.env.NUXT_PUBLIC_MIDTRANS_CLIENT_KEY || '',
      midtransEnv: process.env.NUXT_PUBLIC_MIDTRANS_ENV || 'sandbox',
      // empty = no Cloudflare Web Analytics beacon (storefront only, never /console)
      cfAnalyticsToken: process.env.NUXT_PUBLIC_CF_ANALYTICS_TOKEN || '',
      // empty = Sentry is never loaded; any Sentry-compatible DSN works (GlitchTip too)
      sentryDsn: process.env.NUXT_PUBLIC_SENTRY_DSN || '',
      sentryEnv: process.env.NUXT_PUBLIC_SENTRY_ENV || 'production',
      sentryRelease: process.env.NUXT_PUBLIC_SENTRY_RELEASE || '',
      sentryTracesSampleRate: Number(process.env.NUXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE || 0) || 0,
    }
  }
})