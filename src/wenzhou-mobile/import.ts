import { decodeNovelText, splitNovelText } from '../wenzhou/novel-text-import'
import { sanitizeState, type BookContent, type BookState, type MobileBook, type VolumeChapter } from './storage'
import { listZip, readZip, type ZipEntry } from './zip'
import { chapterLimit, type DraftBackupCatalog, type WritingPosition } from './drafts'
import { versionLimit } from './draft-versions'
import type { Snapshot } from '../wenzhou/types'

const MiB = 1024 * 1024
const image = /\.(?:jpe?g|png|webp|gif|bmp|avif)$/i
const natural = new Intl.Collator('zh-CN', { numeric: true })
const novelTextLimit = 25_000_000

export interface ImportedBook {
  book: MobileBook
  data: BookContent
  state?: BookState
  manuscript?: DraftBackupCatalog & { position?: WritingPosition }
}

function readXml(markup: string) {
  const document = new DOMParser().parseFromString(markup, 'application/xml')
  if (document.getElementsByTagName('parsererror').length) throw new Error('EPUB 目录或资源清单损坏。')
  return document
}
function relative(base: string, link: string) {
  const url = new URL(link.split('#')[0], 'https://book.invalid/' + base)
  if (url.origin !== 'https://book.invalid') return ''
  return decodeURIComponent(url.pathname.slice(1))
}
function epubText(markup: string) {
  // Parse XHTML as a detached XML tree. Some EPUBs ship HTML with non-XML entities.
  const clean = markup.replace(/&nbsp;/g, '&#160;')
  let doc = new DOMParser().parseFromString(clean, 'application/xhtml+xml')
  if (doc.getElementsByTagName('parsererror').length) {
    const text = clean.replace(/<(script|style|svg|head)[\s>][\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<br\b[^>]*>|<\/(?:p|div|section|li|h[1-6])\s*>/gi, '\n\n').replace(/<[^>]*>/g, '')
    return { title: '', body: text.replace(/&(?:amp|lt|gt|quot|apos|#160);/g, entity => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#160;': ' ' })[entity] ?? entity).trim(), images: [] }
  }
  const body = doc.querySelector('body') ?? doc.documentElement
  for (const node of body.querySelectorAll('script, style, noscript')) node.remove()
  const title = body.querySelector('h1, h2, h3')?.textContent?.trim() ?? ''
  const images = Array.from(body.querySelectorAll('img, image')).flatMap(node => {
    const src = node.getAttribute('src') ?? node.getAttribute('href') ?? node.getAttribute('xlink:href')
    return src ? [src] : []
  })
  body.querySelectorAll('br').forEach(node => node.replaceWith(doc.createTextNode('\n')))
  body.querySelectorAll('p, div, section, li, blockquote, h1, h2, h3, h4, h5, h6').forEach(node => node.after(doc.createTextNode('\n\n')))
  body.querySelectorAll('svg').forEach(node => node.remove())
  return { title, body: (body.textContent ?? '').replace(/\n[ \t]+\n/g, '\n\n').replace(/\n{3,}/g, '\n\n').trim(), images }
}

async function epub(file: File) {
  const index = await listZip(file)
  const entries = new Map(index.map(entry => [entry.name, entry]))
  const load = async (name: string, limit = 4 * MiB) => {
    const entry = entries.get(name)
    if (!entry) throw new Error('EPUB 缺少资源 ' + name.slice(0, 140))
    return (await readZip(file, entry, limit)).text()
  }
  const container = readXml(await load('META-INF/container.xml', 128_000))
  const path = container.getElementsByTagNameNS('*', 'rootfile')[0]?.getAttribute('full-path')
  if (!path) throw new Error('EPUB 没有可用的资源清单。')
  const opf = readXml(await load(path))
  const title = opf.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim()
  const author = opf.getElementsByTagNameNS('*', 'creator')[0]?.textContent?.trim()
  const manifest = new Map(Array.from(opf.getElementsByTagNameNS('*', 'item')).map(node => [
    node.getAttribute('id'), relative(path, node.getAttribute('href') ?? ''),
  ]))
  const spine = Array.from(opf.getElementsByTagNameNS('*', 'itemref'))
  if (!spine.length || spine.length > 3000) throw new Error('无法读取 EPUB 的阅读顺序。')
  const chapters: VolumeChapter[] = []
  const pages: ZipEntry[] = []
  let chars = 0
  for (const node of spine) {
    const name = manifest.get(node.getAttribute('idref'))
    if (!name || !entries.has(name)) continue
    if (image.test(name)) {
      pages.push(entries.get(name)!)
      continue
    }
    if (!/\.(?:x?html?|xml)$/i.test(name)) continue
    const info = epubText(await load(name))
    for (const href of info.images) {
      const entry = entries.get(relative(name, href))
      if (entry && image.test(entry.name)) pages.push(entry)
    }
    if (info.body) {
      chars += info.body.length
      if (chars > novelTextLimit) throw new Error('EPUB 正文超过本版的 2500 万字符上限。')
      chapters.push({ id: crypto.randomUUID(), title: (info.title || '第 ' + (chapters.length + 1) + ' 节').slice(0, 160), body: info.body })
    }
  }
  if (pages.length >= 2 && chars < pages.length * 70) return { title, author, data: { kind: 'archive', file, pages } as BookContent, count: pages.length }
  if (!chapters.length && pages.length) return { title, author, data: { kind: 'archive', file, pages } as BookContent, count: pages.length }
  if (!chapters.length) throw new Error('EPUB 中没有可阅读的正文或图片。')
  return { title, author, data: { kind: 'novel', chapters } as BookContent, count: chapters.length }
}

function restored(data: unknown) {
  const backup = data as { format?: string; version?: number; book?: { title?: string; author?: string; chapterIds?: string[]; volumes?: DraftBackupCatalog['volumes'] }; chapters?: (Omit<VolumeChapter, 'deletedAt'> & { deletedAt?: string })[]; histories?: Record<string, Snapshot[]>; state?: unknown; mobileWriting?: { position?: WritingPosition } }
  const desktop = backup?.format === 'haijing-wenzhou-backup'
  if ((!desktop && backup?.format !== 'haijing-wenzhou-mobile') || backup.version !== 1 || !Array.isArray(backup.chapters) || backup.chapters.length > 3000) {
    throw new Error('此文件不是可读取的文舟备份。')
  }
  const writable = desktop && typeof backup.mobileWriting === 'object' && backup.mobileWriting !== null
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
  let chars = 0
  const byId = new Map<string, VolumeChapter>()
  for (const chapter of backup.chapters) {
    if (!chapter || typeof chapter.id !== 'string' || typeof chapter.body !== 'string' || typeof chapter.title !== 'string' || byId.has(chapter.id)) throw new Error('备份的章节目录不完整。')
    if (!writable && chapter.deletedAt) continue
    chars += chapter.body.length
    if (chars > novelTextLimit) throw new Error('备份正文超过本版的 2500 万字符上限。')
    const removed = chapter.deletedAt ? Date.parse(chapter.deletedAt) : 0
    byId.set(chapter.id, { id: chapter.id, title: chapter.title.slice(0, 160), body: chapter.body,
      volumeId: writable && typeof chapter.volumeId === 'string' ? chapter.volumeId : undefined,
      deletedAt: writable && Number.isFinite(removed) && removed > 0 ? removed : undefined })
  }
  const order = desktop && Array.isArray(backup.book?.chapterIds) ? backup.book.chapterIds : [...byId.keys()]
  const chapters = [...new Set(order)].flatMap(id => byId.get(id) ?? [])
  if (!chapters.length) throw new Error('备份中没有可阅读的章节。')
  let manuscript: ImportedBook['manuscript']
  if (writable) {
    const titles = new Set<string>()
    const volumes = Array.isArray(backup.book?.volumes) ? backup.book.volumes.slice(0, 500)
      .filter(volume => volume && typeof volume.id === 'string' && uuid.test(volume.id) && typeof volume.title === 'string'
        && volume.title.trim() && !titles.has(volume.id) && titles.add(volume.id))
      .map(volume => ({ id: volume.id, title: volume.title.trim().slice(0, 160) })) : undefined
    const versions: NonNullable<DraftBackupCatalog['versions']> = []
    for (const chapter of chapters) {
      const history = backup.histories?.[chapter.id]
      if (!Array.isArray(history)) continue
      for (const value of history.slice(-versionLimit)) {
        if (!value || typeof value.id !== 'string' || !uuid.test(value.id) || value.chapterId !== chapter.id
          || typeof value.body !== 'string' || value.body.length > chapterLimit || typeof value.title !== 'string'
          || !Number.isSafeInteger(value.revision) || value.revision < 0 || !['manual', 'auto', 'restore'].includes(value.kind)) continue
        const captured = Date.parse(value.createdAt)
        if (Number.isFinite(captured)) versions.push({ id: value.id, chapterId: chapter.id, kind: value.kind,
          body: value.body, title: value.title.slice(0, 160), captured, revision: value.revision })
      }
    }
    manuscript = { position: backup.mobileWriting?.position, volumes, versions }
  }
  return { title: backup.book?.title, author: backup.book?.author, data: { kind: 'novel', chapters } as BookContent,
    count: chapters.filter(chapter => !chapter.deletedAt).length, state: desktop ? undefined : sanitizeState(backup.state), manuscript }
}

export async function importBook(file: File): Promise<ImportedBook> {
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? ''
  const limit = ['zip', 'cbz'].includes(extension) ? 512 : 100
  if (!file.size || file.size > limit * MiB) throw new Error('请选择不超过 ' + limit + ' MB 的有效文件。')
  const fallback = file.name.replace(/(?:\.wenzhou(?:-mobile)?|\.[^.]+)\.[^.]+$|\.[^.]+$/i, '').slice(0, 160) || '未命名'
  const id = crypto.randomUUID()
  let info: { title?: string; author?: string; data: BookContent; count: number; state?: BookState; manuscript?: ImportedBook['manuscript'] }
  if (extension === 'epub') info = await epub(file)
  else if (extension === 'json') info = restored(JSON.parse(await file.text()))
  else if (extension === 'cbz' || extension === 'zip') {
    const pages = (await listZip(file)).filter(entry => image.test(entry.name) && !/(?:^|\/)[._][^/]*\//.test(entry.name) && !/(?:^|\/)\._/.test(entry.name))
      .sort((a, b) => natural.compare(a.name, b.name))
    if (!pages.length) throw new Error('压缩包里没有可阅读的漫画图片。')
    info = { data: { kind: 'archive', file, pages }, count: pages.length }
  } else if (extension === 'pdf') {
    const { pdfPageCount } = await import('./pdf')
    info = { data: { kind: 'pdf', file }, count: await pdfPageCount(file) }
  } else if (['txt', 'text', 'md'].includes(extension)) {
    const decoded = decodeNovelText(new Uint8Array(await file.arrayBuffer()))
    if (decoded.text.length > novelTextLimit) throw new Error('TXT 正文超过本版的 2500 万字符上限。')
    const { chapters } = splitNovelText(decoded.text, fallback)
    info = { data: { kind: 'novel', chapters: chapters.map(section => ({ id: crypto.randomUUID(), title: section.title, body: section.content })) }, count: chapters.length }
  } else throw new Error('请选择 TXT、EPUB、PDF、CBZ、ZIP 或文舟备份。')
  return { book: { id, title: typeof info.title === 'string' && info.title.trim() ? info.title.trim().slice(0, 160) : fallback,
    author: typeof info.author === 'string' ? info.author.trim().slice(0, 80) : '', format: extension === 'json' ? '文舟备份' : extension.toUpperCase(),
    kind: info.data.kind === 'novel' ? 'novel' : 'comic', count: info.count, added: Date.now(), tone: parseInt(id[0], 16) % 5 }, data: info.data, state: info.state, manuscript: info.manuscript }
}
