import path from 'node:path'
import fs from 'node:fs'
import { _electron as electron } from 'playwright'

// Checks one AI connection end to end through the app's own code path, in a throwaway profile.
// The key is read from WENZHOU_KEY and is never printed.
const exe = process.env.WENZHOU_TEST_EXE, key = process.env.WENZHOU_KEY, base = process.env.WENZHOU_BASE || 'https://api.deepseek.com', model = process.env.WENZHOU_MODEL || 'deepseek-chat'
if (!exe || !key) { console.error('WENZHOU_TEST_EXE and WENZHOU_KEY are required'); process.exit(2) }
const root = path.resolve('../ai-key-check-' + Date.now())
const profile = path.join(root, 'profile'), library = path.join(root, 'books')
fs.mkdirSync(profile, { recursive: true }); fs.mkdirSync(library, { recursive: true })
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: library }
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + profile], env })
const page = await app.firstWindow()
page.setDefaultTimeout(60000)
await page.waitForSelector('.wz-shelf')

const saved = await page.evaluate(async ({ key, base, model }) => {
  const id = crypto.randomUUID()
  const list = await window.wenzhou.aiSave({ id, name: '验收连接', provider: 'custom', model, baseUrl: base, maxTokens: 2048, apiKey: key })
  return { id, list: list.map(c => ({ id: c.id, name: c.name, model: c.model, baseUrl: c.baseUrl, hasKey: c.hasKey })) }
}, { key, base, model })
console.log('saved: ' + JSON.stringify(saved.list))

let models = null
try { models = await page.evaluate(id => window.wenzhou.aiModels(id), saved.id) } catch (error) { models = 'ERROR: ' + error.message }
console.log('models: ' + (Array.isArray(models) ? JSON.stringify(models.slice(0, 12)) + (models.length > 12 ? ` …(${models.length})` : '') : models))

let reply = null
try {
  reply = await page.evaluate(id => window.wenzhou.aiGenerate({ requestId: crypto.randomUUID(), connectionId: id, task: '资料识别', instruction: '只回答两个字：可用', text: '测试', context: '' }), saved.id)
  reply = typeof reply === 'string' ? reply.slice(0, 200) : JSON.stringify(reply).slice(0, 300)
} catch (error) { reply = 'ERROR: ' + error.message }
console.log('generate: ' + reply)

await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
console.log('root: ' + root)
