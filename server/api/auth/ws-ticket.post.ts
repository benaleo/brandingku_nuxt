import { defineEventHandler, setResponseHeader, setResponseStatus } from 'h3'

// Mints a short-lived single-use websocket ticket for the signed-in visitor. The session token
// stays in the HttpOnly cookie; the browser only ever holds the ticket.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (!readAuthToken(event)) {
    setResponseStatus(event, 401)
    return { error: 'Not signed in' }
  }
  const upstream = upstreamGraphqlUrl()
  if (!upstream) {
    setResponseStatus(event, 500)
    return { error: 'Service is not available' }
  }
  try {
    const res = await $fetch<any>(upstream, {
      method: 'POST',
      headers: upstreamAuthHeaders(event, { 'Content-Type': 'application/json', 'Accept': '*/*' }),
      body: { query: 'mutation IssueWsTicket { issueWsTicket { ticket expires_in } }' },
      timeout: 10000,
      retry: 0,
      responseType: 'json',
    })
    const issued = res?.data?.issueWsTicket
    if (issued?.ticket) return { ticket: issued.ticket, expires_in: issued.expires_in }
    const code = res?.errors?.[0]?.extensions?.code
    setResponseStatus(event, code === 'UNAUTHENTICATED' ? 401 : 502)
    return { error: code === 'UNAUTHENTICATED' ? 'Not signed in' : 'Service temporarily unavailable' }
  } catch (err: any) {
    console.error('[ws-ticket] upstream error', { message: err?.message, name: err?.name })
    setResponseStatus(event, 502)
    return { error: 'Service temporarily unavailable' }
  }
})
