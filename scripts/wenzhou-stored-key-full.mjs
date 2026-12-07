// Same as wenzhou-stored-key-check.mjs, but also copies the profile files the cipher may depend on
// (Local State), so a failure can be told apart from "the copy lost something the real profile has".
// The real profile is only read; the key is never printed.
import path from 'node:path'
import fs from 'node:fs'
import { _electron as electron } from 'playwright'

const exe = process.env.WENZHOU_TEST_EXE, aiFile = process.env.WENZHOU_AI_FILE
if (!exe || !aiFile) { console.error('WENZHOU_TEST_EXE and WENZHOU_AI_FILE are required'); process.exit(2) }
const root = path.resolve('../stored-key-full-' + Date.now())
const profile = path.join(root, 'profile'), library = path.join(root, 'books')
fs.mkdirSync(profile, { recursive: true }); fs.mkdirSync(library, { recursive: true })
const source = path.dirname(aiFile)
const copied = []
for (const name of ['ai-connections.json', 'Local State', 'preferences.json']) {
  const from = path.join(source, name)
  if (fs.existsSync(from)) { fs.copyFileSync(from, path.join(profile, name)); copied.push(name) }
}
console.log('copied: ' + copied.join(', '))
const local = JSON.parse(fs.readFileSync(path.join(profile, 'Local State'), 'utf8'))
console.log('Local State has os_crypt.encrypted_key: ' + Boolean(local?.os_crypt?.encrypted_key))

const env = { ...process.env, WENZHOU_LIBRARY_ROOT: library }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + profile], env })
const page = await app.firstWindow()
page.setDefaultTimeout(60000)
await page.waitForSelector('.wz-shelf')

const list = await page.evaluate(() => window.wenzhou.aiConnections())
console.log('connections: ' + JSON.stringify(list.map(c => ({ name: c.name, provider: c.provider, model: c.model, baseUrl: c.baseUrl, hasKey: c.hasKey }))))
for (const c of list) {
  try { const models = await page.evaluate(id => window.wenzhou.aiModels(id), c.id); console.log('models: ' + JSON.stringify(models).slice(0, 400)) }
  catch (error) { console.log('models: ERROR: ' + error.message) }
  try {
    const r = await page.evaluate(id => window.wenzhou.aiGenerate({ requestId: crypto.randomUUID(), connectionId: id, task: '资料识别', instruction: '只回答两个字：可用', text: '测试', context: '' }), c.id)
    console.log('generate: ' + (typeof r === 'string' ? r.slice(0, 160) : JSON.stringify(r).slice(0, 240)))
  } catch (error) { console.log('generate: ERROR: ' + error.message) }
}
await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
console.log('root: ' + root)
