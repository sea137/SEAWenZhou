// Read the central directory from the file tail; decode only entries the reader requests.
export interface ZipEntry { name: string; offset: number; method: number; size: number; packed: number }

const viewOf = async (blob: Blob) => new DataView(await blob.arrayBuffer())
const uint16 = (view: DataView, at: number) => view.getUint16(at, true)
const uint32 = (view: DataView, at: number) => view.getUint32(at, true)

export async function listZip(file: Blob): Promise<ZipEntry[]> {
  const tail = await viewOf(file.slice(Math.max(0, file.size - 65_557)))
  let end = tail.byteLength - 22
  while (end >= 0 && (uint32(tail, end) !== 0x06054b50 || end + 22 + uint16(tail, end + 20) !== tail.byteLength)) end--
  if (end < 0) throw new Error('找不到 ZIP 或 EPUB 的文件索引。')
  const count = uint16(tail, end + 10), size = uint32(tail, end + 12), start = uint32(tail, end + 16)
  if (uint16(tail, end + 4) || uint16(tail, end + 6) || count > 15000 || size > 24_000_000 || start + size > file.size) {
    throw new Error('此压缩包使用了分卷、ZIP64 或过大的文件索引。')
  }
  const index = await viewOf(file.slice(start, start + size))
  const utf8 = new TextDecoder('utf-8', { fatal: true })
  const fallback = new TextDecoder('gb18030')
  const entries: ZipEntry[] = []
  for (let at = 0, i = 0; i < count; i++) {
    if (at + 46 > index.byteLength || uint32(index, at) !== 0x02014b50) throw new Error('压缩包索引不完整。')
    const flags = uint16(index, at + 8)
    const length = uint16(index, at + 28)
    const next = at + 46 + length + uint16(index, at + 30) + uint16(index, at + 32)
    if (next > index.byteLength) throw new Error('压缩包索引长度无效。')
    const nameBytes = new Uint8Array(index.buffer, at + 46, length)
    let name: string
    try { name = utf8.decode(nameBytes) } catch { name = fallback.decode(nameBytes) }
    if (!(flags & 1) && name && !name.endsWith('/') && !/(?:^|\/)\.\.(?:\/|$)|[\\\x00]|^\//.test(name)) {
      entries.push({ name, offset: uint32(index, at + 42), method: uint16(index, at + 10), packed: uint32(index, at + 20), size: uint32(index, at + 24) })
    }
    at = next
  }
  return entries
}

export async function readZip(file: Blob, entry: ZipEntry, limit: number) {
  if (entry.size > limit || entry.packed > limit + 65_536) throw new Error('压缩包中的单页文件过大。')
  const header = await viewOf(file.slice(entry.offset, entry.offset + 30))
  if (header.byteLength !== 30 || uint32(header, 0) !== 0x04034b50) throw new Error('压缩包页面已损坏。')
  const from = entry.offset + 30 + uint16(header, 26) + uint16(header, 28)
  if (from + entry.packed > file.size) throw new Error('压缩包页面不完整。')
  const packed = file.slice(from, from + entry.packed)
  if (entry.method === 0 && entry.packed === entry.size) return packed
  if (entry.method !== 8) throw new Error('该压缩页使用了暂不支持的压缩方式。')
  const reader = packed.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const slices: Uint8Array<ArrayBuffer>[] = []
  let total = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.length
      if (total > entry.size) throw new Error('解压长度与索引不匹配。')
      slices.push(value)
    }
  } finally {
    if (total !== entry.size) await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  if (total !== entry.size) throw new Error('压缩页不完整。')
  return new Blob(slices)
}
