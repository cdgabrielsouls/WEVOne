export default async (request: Request) => {
  const configuredOrigin = process.env.WEVONE_API_ORIGIN
  if (!configuredOrigin) {
    return Response.json({ error: 'The WEVOne API origin is not configured.' }, { status: 503 })
  }

  const requestUrl = new URL(request.url)
  const apiPath = requestUrl.pathname.startsWith('/api/')
    ? requestUrl.pathname
    : requestUrl.pathname.replace(/^\/\.netlify\/functions\/api/, '/api')
  const upstreamUrl = new URL(`${apiPath}${requestUrl.search}`, configuredOrigin)
  const headers = new Headers(request.headers)
  headers.delete('host')
  headers.delete('connection')
  headers.delete('content-length')
  headers.delete('accept-encoding')

  let upstream: Response
  try {
    upstream = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD'
        ? undefined
        : await request.arrayBuffer(),
      redirect: 'manual',
    })
  } catch (error) {
    console.error('Netlify API proxy request failed.', error)
    return Response.json({ error: 'The WEVOne API could not be reached.' }, { status: 502 })
  }

  const responseHeaders = new Headers(upstream.headers)
  responseHeaders.delete('content-encoding')
  responseHeaders.delete('content-length')
  const setCookies = upstream.headers.getSetCookie()
  if (setCookies.length > 0) {
    responseHeaders.delete('set-cookie')
    for (const cookie of setCookies) responseHeaders.append('set-cookie', cookie)
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  })
}
