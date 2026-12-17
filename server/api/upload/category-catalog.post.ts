import { defineEventHandler, getHeader, getQuery, readRawBody, setResponseStatus } from 'h3'
import { useRuntimeConfig } from '#imports'

// Forwards the multipart catalog upload to the API so the HttpOnly session cookie, which the API
// origin never sees, can be turned into the bearer header. The body goes through untouched.
export default defineEventHandler(async (event) => {
  const API_URL = useRuntimeConfig().public.API_URL
  const id = String(getQuery(event).id ?? '')
  if (!API_URL || !/^\d{1,10}$/.test(id)) {
    setResponseStatus(event, API_URL ? 400 : 500)
    return { error: API_URL ? 'ID kategori tidak valid.' : 'Service is not available' }
  }
  const contentType = getHeader(event, 'content-type')
  const rawBody = await readRawBody(event, false)
  if (!contentType || !rawBody?.length) {
    setResponseStatus(event, 400)
    return { error: 'Berkas unggahan tidak ditemukan.' }
  }
  try {
    const res = await $fetch.raw<Record<string, unknown>>(
      `${String(API_URL).replace(/\/+$/, '')}/upload/category-catalog?id=${id}`,
      {
        method: 'POST',
        headers: upstreamAuthHeaders(event, { 'Content-Type': contentType, 'Accept': 'application/json' }),
        body: rawBody,
        timeout: 300000,
        retry: 0,
        responseType: 'json',
      },
    )
    setResponseStatus(event, res.status)
    return res._data
  } catch (err: any) {
    const status = Number(err?.statusCode ?? err?.status ?? err?.response?.status) || 502
    const message = typeof err?.data?.error === 'string' ? err.data.error : ''
    console.error('[category-catalog] upstream error', { status, message: err?.message })
    setResponseStatus(event, status >= 400 && status <= 599 ? status : 502)
    return { error: message || 'Upload katalog gagal. Silakan coba lagi.' }
  }
})
