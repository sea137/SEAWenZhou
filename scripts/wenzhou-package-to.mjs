// Packages the current staged build into a SEPARATE output directory, because the default
// release-wenzhou/win-unpacked is held open by another process and cannot be replaced.
// The installed program at E:/ArtCraft/海京文舟/软件 is not touched.
import { spawnSync } from 'node:child_process'
import path from 'node:path'

process.env.PATH = path.resolve('node_modules/.bin') + path.delimiter + process.env.PATH
process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false'
const output = process.env.WENZHOU_PACKAGE_OUTPUT || '../release-wenzhou-next'
const args = [
  'scripts/wenzhou-package-entry.cjs',
  '--projectDir', 'build-wenzhou-app',
  '--config', path.resolve('electron-builder.wenzhou.config.cjs'),
  '--config.directories.output=' + output,
  '--win', 'nsis', '--x64', '--publish', 'never',
]
console.log('output directory: ' + output)
const result = spawnSync(process.execPath, args, { stdio: 'inherit', windowsHide: true, env: process.env })
if (result.error) throw result.error
process.exitCode = result.status || 0
