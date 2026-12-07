// Sends the key to the service the app would call and prints only status + body (never the key).
const key = process.env.WENZHOU_KEY
const base = (process.env.WENZHOU_BASE || 'https://api.deepseek.com').replace(/\/+$/, '')
if (!key) { console.error('WENZHOU_KEY is required'); process.exit(2) }
const probe = async (path, init) => {
  const started = Date.now()
  try {
    const res = await fetch(base + path, {
      ...init,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(30000),
    })
    const text = await res.text()
    console.log(`${init?.method || 'GET'} ${base}${path} -> HTTP ${res.status} in ${Date.now() - started}ms`)
    console.log('  body: ' + text.slice(0, 700).replace(/\s+/g, ' '))
  } catch (error) {
    console.log(`${init?.method || 'GET'} ${base}${path} -> network error: ${error.message}`)
  }
}
await probe('/models')
await probe('/chat/completions', {
  method: 'POST',
  body: JSON.stringify({
    model: process.env.WENZHOU_MODEL || 'deepseek-chat',
    messages: [{ role: 'user', content: '只回答两个字：可用' }],
    max_tokens: 16,
    stream: false,
  }),
})
