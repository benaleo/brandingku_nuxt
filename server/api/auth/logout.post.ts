import { defineEventHandler } from 'h3'

// drops the HttpOnly session copy; JS cannot do it, so logout flows that only clear the readable cookie call this
export default defineEventHandler((event) => {
  clearSessionCookie(event)
  return { ok: true }
})
