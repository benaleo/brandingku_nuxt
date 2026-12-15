// the server-rendered session state may be stale on prerendered or cached pages: re-read the cookies
export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hook('app:mounted', () => {
    useSession().sync()
  })
})
