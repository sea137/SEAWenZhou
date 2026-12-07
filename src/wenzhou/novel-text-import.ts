import type {EpubReading} from './epub-reading-model'

export interface ImportedChapter { title: string; content: string;role?:'body'|'frontmatter'|'backmatter';reading?:EpubReading }
export function decodeNovelText(buffer: Uint8Array<ArrayBuffer>): { text: string; encoding: string } {
  let text: string, encoding: string
  if (buffer[0] === 0xff && buffer[1] === 0xfe) { text = new TextDecoder('utf-16le', { fatal: true }).decode(buffer); encoding = 'UTF-16LE' }
  else if (buffer[0] === 0xfe && buffer[1] === 0xff) { text = new TextDecoder('utf-16be', { fatal: true }).decode(buffer); encoding = 'UTF-16BE' }
  else { try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer); encoding = 'UTF-8' } catch { text = new TextDecoder('gb18030', { fatal: true }).decode(buffer); encoding = 'GB18030' } }
  return { text: text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), encoding }
}
function chineseNumber(value: string): number {
  if (/^\d+$/.test(value)) return Number(value)
  const digits: Record<string,number> = { 零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9 }, units: Record<string,number> = { 十:10,百:100,千:1000 }
  let total=0,current=0
  for(const char of value) { if(char in digits)current=digits[char];else if(char in units){total+=(current||1)*units[char];current=0}else return NaN }
  return total+current
}
/** Deterministic chapter recognition; ambiguous bare numbering is disclosed to the author. */
export function splitNovelText(source: string, fallback: string): { chapters: ImportedChapter[]; warnings: string[] } {
  const text=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'), warnings: string[]=[]
  if(!text.trim())throw new Error('所选文件没有可以导入的正文。')
  const explicit=[...text.matchAll(/^[\t 　]*(?:#{1,6}[\t ]+)?第[零〇一二三四五六七八九十百千万两\d]+[章回节][^\n]*$/gm)]
  let headings: { index:number; length:number; title:string }[]=explicit.map(m=>({index:m.index!,length:m[0].length,title:m[0].trim().replace(/^#{1,6}\s*/,'').replace(/^第[零〇一二三四五六七八九十百千万两\d]+[章回节]\s*/,'')||'未命名'}))
  if(!headings.length){
    const numbered=[...text.matchAll(/^[\t 　]*([零〇一二三四五六七八九十百千两\d]{1,7})[\t 　]*$/gm)]
    const sequence=numbered.length>=3 && [1,2].includes(chineseNumber(numbered[0][1])) && numbered.every((m,i)=>!i||chineseNumber(m[1])===chineseNumber(numbered[i-1][1])+1)
    if(sequence){headings=numbered.map(m=>({index:m.index!,length:m[0].length,title:m[1]}));warnings.push('按连续独立数字识别章节，请核对目录；首章未标号时保留开头正文。')}
    else headings=[...text.matchAll(/^#{1,2}[\t ]+([^\n]+)$/gm)].map(m=>({index:m.index!,length:m[0].length,title:m[1].trim()}))
  }
  const chapters: ImportedChapter[]=[]
  if(!headings.length) chapters.push({title:fallback.slice(0,160)||'正文',content:text.trim()})
  else{
    const front=text.slice(0,headings[0].index).trim()
    if(front)chapters.push({title:headings[0].title==='二'?'一':'卷首',content:front,...(headings[0].title==='二'?{}:{role:'frontmatter' as const})})
    headings.forEach((h,i)=>{const content=text.slice(h.index+h.length,headings[i+1]?.index??text.length).trim();if(content)chapters.push({title:h.title.slice(0,160),content});else warnings.push('空章节“'+h.title.slice(0,40)+'”未导入。')})
  }
  if(!chapters.length)throw new Error('只找到标题，没有可以导入的正文。')
  if(chapters.length>1000)throw new Error('单次最多导入1000章，请分批导入。')
  return {chapters,warnings}
}
