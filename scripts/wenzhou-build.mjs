import { build as bundle } from 'esbuild'
import { build } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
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
const built = await build({ configFile: 'vite.wenzhou.config.ts' })
fs.renameSync('dist-wenzhou/wenzhou.html', 'dist-wenzhou/index.html')
const mainInputs = []
for (const entry of ['main', 'preload', 'comic-pdf-worker', 'comic-ebook-worker']) { const result = await bundle({ entryPoints: [`electron/wenzhou/${entry}.ts`], outfile: `dist-electron-wenzhou/${entry}.cjs`, bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron'], sourcemap: false, metafile: true }); mainInputs.push(...Object.keys(result.metafile.inputs)) }
for(const name of ['cmaps','standard_fonts','wasm','iccs'])copyDir(path.resolve('node_modules/pdfjs-dist',name),path.resolve('dist-wenzhou/pdf-assets',name))
const stage = path.resolve('build-wenzhou-app')
fs.mkdirSync(stage, { recursive: true })
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ name: 'haijing-wenzhou', productName: '海京文舟', version: pkg.version, description: '海京·文舟 本地小说写作工作室', main: 'dist-electron-wenzhou/main.cjs', author: '海京', license: 'GPL-3.0-only' }, null, 2))
for (const dir of ['dist-wenzhou', 'dist-electron-wenzhou']) {
  // Clean only these generated staging directories, so old hashed bundles do not accumulate in installers.
  const target = path.resolve(stage, dir)
  if (path.dirname(target) !== stage || (fs.existsSync(target) && path.dirname(fs.realpathSync(target)) !== fs.realpathSync(stage))) throw new Error('Unsafe generated staging path')
  fs.rmSync(target, { recursive: true, force: true })
  copyDir(dir, target)
}
fs.copyFileSync('LICENSE', path.join(stage, 'LICENSE'))
fs.copyFileSync('WENZHOU-NOTICES.md', path.join(stage, 'WENZHOU-NOTICES.md'))
if (fs.existsSync('build/wenzhou.ico')) fs.copyFileSync('build/wenzhou.ico', path.join(stage, 'wenzhou.ico'))
fs.mkdirSync(path.join(stage, 'licenses'), { recursive: true })
const packageRoots = new Set()
for (const result of Array.isArray(built) ? built : [built]) for (const chunk of result.output) {
  if (chunk.type !== 'chunk') continue
  for (const source of Object.keys(chunk.modules)) {
    if (!source.includes('/node_modules/')) continue
    let dir = path.dirname(source)
    while (dir !== path.dirname(dir)) {
      if (fs.existsSync(path.join(dir, 'package.json'))) { packageRoots.add(dir); break }
      dir = path.dirname(dir)
    }
  }
}
for (const source of mainInputs) {
  if (!source.replaceAll('\\','/').includes('node_modules/')) continue
  let dir = path.dirname(path.resolve(source))
  while (dir !== path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'package.json'))) { packageRoots.add(dir); break }
    dir = path.dirname(dir)
  }
}
const manifest = []
for (const dir of packageRoots) {
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  manifest.push({ name: info.name, version: info.version, license: info.license })
  for (const file of fs.readdirSync(dir).filter(f => /^(?:licen[cs]e|notice)(?:\.|$)/i.test(f))) {
    if (fs.statSync(path.join(dir, file)).isFile()) fs.copyFileSync(path.join(dir, file), path.join(stage, 'licenses', info.name.replaceAll('/', '-') + '-' + file))
  }
}
fs.writeFileSync(path.join(stage, 'licenses', 'dependencies.json'), JSON.stringify(manifest, null, 2))
console.log(`Built ${pkg.name}: ${stage}`)
