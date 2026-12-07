// NSIS still uses Win32 path limits for !include. Keep its unmodified templates
// outside pnpm's deeply nested dependency path without changing node_modules.
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
// 递归复制目录：等价于 fs.cpSync(src, dst, { recursive: true })，但绕开 Node 在含中文路径下递归 cpSync 会静默退出(exit 127)的问题。
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name), to = path.join(dst, entry.name)
    if (entry.isDirectory()) copyDir(from, to)
    else if (entry.isSymbolicLink()) { const target = fs.readlinkSync(from); try { fs.symlinkSync(target, to) } catch { fs.copyFileSync(from, to) } }
    else fs.copyFileSync(from, to)
  }
}
const cli = require.resolve(path.resolve('node_modules/electron-builder/cli.js'))
const builderRequire = createRequire(cli)
const manager = builderRequire('app-builder-lib/out/util/pathManager')
for (const [method, directory] of [['getTemplatePath', 'templates'], ['getVendorPath', 'vendor']]) {
  const original = manager[method]('')
  if (!fs.existsSync(original)) continue
  const short = path.resolve('.wenzhou-builder', directory)
  fs.mkdirSync(short, { recursive: true })
  copyDir(original, short)
  manager[method] = file => path.join(short, file || '')
}
require(cli)
