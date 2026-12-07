import { spawnSync } from 'node:child_process'
import path from 'node:path'
process.env.PATH = path.resolve('node_modules/.bin') + path.delimiter + process.env.PATH
process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false'
const result = spawnSync(process.execPath, ['scripts/wenzhou-package-entry.cjs', '--projectDir', 'build-wenzhou-app', '--config', path.resolve('electron-builder.wenzhou.config.cjs'), '--win', 'nsis', '--x64', '--publish', 'never'], { stdio: 'inherit', windowsHide: true, env: process.env })
if (result.error) throw result.error
process.exitCode = result.status || 0
