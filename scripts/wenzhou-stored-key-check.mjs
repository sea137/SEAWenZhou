// Asks the service the app is already configured for, using a COPY of the real ai-connections.json.
// The real profile is never opened or written; the key itself is never printed.
import path from 'node:path'
import fs from 'node:fs'
import { _electron as electron } from 'playwright'

const exe = process.env.WENZHOU_TEST_EXE, aiFile = process.env.WENZHOU_AI_FILE
if (!exe || !aiFile) { console.error('WENZHOU_TEST_EXE and WENZHOU_AI_FILE are required'); process.exit(2) }
const root = path.resolve('../stored-key-check-' + Date.now())
const profile = path.join(root, 'profile'), library = path.join(root, 'books')
fs.mkdirSync(profile, { recursive: true }); fs.mkdirSync(library, { recursive: true })
fs.copyFileSync(aiFile, path.join(profile, 'ai-connections.json'))
const env = { ...process.env, WENZHOU_LIBRARY_ROOT: library }
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + profile], env })
const page = await app.firstWindow()
page.setDefaultTimeout(60000)
await page.waitForSelector('.wz-shelf')

const list = await page.evaluate(() => window.wenzhou.aiConnections())
console.log('connections: ' + JSON.stringify(list.map(c => ({ name: c.name, provider: c.provider, model: c.model, baseUrl: c.baseUrl, maxTokens: c.maxTokens, hasKey: c.hasKey }))))

for (const c of list) {
  let models
  try { models = await page.evaluate(id => window.wenzhou.aiModels(id), c.id) } catch (error) { models = 'ERROR: ' + error.message }
  console.log('models: ' + (Array.isArray(models) ? JSON.stringify(models.slice(0, 20)) + (models.length > 20 ? ` …(${models.length})` : '') : models))

  let reply
  try {
    const r = await page.evaluate(id => window.wenzhou.aiGenerate({ requestId: crypto.randomUUID(), connectionId: id, task: '资料识别', instruction: '只回答两个字：可用', text: '测试', context: '' }), c.id)
    reply = typeof r === 'string' ? r.slice(0, 160) : JSON.stringify(r).slice(0, 240)
  } catch (error) { reply = 'ERROR: ' + error.message }
  console.log('generate: ' + reply)
}

await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
console.log('root: ' + root)
