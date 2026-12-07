import { execFile } from 'node:child_process'
import type { FontInfo } from '../../src/wenzhou/types'
const names: Record<string, string> = { SimSun: '宋体', NSimSun: '新宋体', SimHei: '黑体', KaiTi: '楷体', FangSong: '仿宋', DengXian: '等线', 'DengXian Light': '等线 Light', 'Microsoft YaHei': '微软雅黑', 'Microsoft YaHei UI': '微软雅黑 UI', 'Microsoft JhengHei': '微软正黑体', 'Microsoft JhengHei UI': '微软正黑体 UI' }
let cached: Promise<FontInfo[]> | undefined
export function installedFonts(): Promise<FontInfo[]> {
  if (cached) return cached
  cached = new Promise((resolve, reject) => {
    const script = `[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); Add-Type -AssemblyName System.Drawing; $collection=[System.Drawing.Text.InstalledFontCollection]::new(); try { ConvertTo-Json -InputObject @($collection.Families | ForEach-Object { $_.Name } | Sort-Object -Unique) -Compress } finally { $collection.Dispose() }`
    execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true, encoding: 'utf8', timeout: 12000, maxBuffer: 2 * 1024 * 1024 }, (error, stdout) => {
      if (error) { cached = undefined; reject(new Error('暂时无法读取系统字体，请使用常用字体列表或重试。')); return }
      try {
        const raw: string[] = JSON.parse(stdout.replace(/^\uFEFF/, ''))
        const families = [...new Set(raw.flatMap(name => name.replace(/\s*\([^)]*\)\s*$/g, '').split(/\s*&\s*/)).map(s => s.trim()).filter(s => s && s.length <= 100 && !s.startsWith('@')))]
        resolve(families.sort((a, b) => a.localeCompare(b, 'zh-CN')).map(family => ({ family, label: names[family] ? `${names[family]} · ${family}` : family })))
      } catch { cached = undefined; reject(new Error('系统字体列表格式无效。')) }
    })
  })
  return cached
}
