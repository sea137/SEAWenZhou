import fs from 'node:fs'
import path from 'node:path'
import * as yauzl from 'yauzl'
import { decodeNovelText, splitNovelText, type ImportedChapter } from '../../src/wenzhou/novel-text-import'
export { decodeNovelText, splitNovelText, type ImportedChapter } from '../../src/wenzhou/novel-text-import'
import { extractEpubChapters, EpubExtractionError } from '../services/epub-extraction-service'
import {NOVEL_IMPORT_MAX_BYTES} from './import-size'

export interface ImportedNovel { title: string; format: string; warnings: string[]; chapters: ImportedChapter[] }
export const novelExtensions = ['txt', 'text', 'md', 'epub', 'docx', 'html', 'htm']
function entities(value: string): string {
  const named: Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(whole,part:string)=>{if(part[0]!=='#')return named[part.toLowerCase()]??whole;const hex=part[1].toLowerCase()==='x',num=Number.parseInt(part.slice(hex?2:1),hex?16:10);return Number.isSafeInteger(num)&&num>0&&num<=0x10ffff&&!(num>=0xd800&&num<=0xdfff)?String.fromCodePoint(num):whole})
}
function htmlText(html: string): string {
  const body=/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(html)?.[1]??html
  return entities(body.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|svg|noscript|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<h([12])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi,(_,level,content)=>'\n\n'+('#'.repeat(Number(level)))+' '+content+'\n\n').replace(/<br\b[^>]*\/?\s*>/gi,'\n').replace(/<\/(?:p|div|li|section|article|tr|h[1-6])\s*>/gi,'\n\n').replace(/<[^>]*>/g,'')).replace(/\r\n?/g,'\n').replace(/\n[\t ]+\n/g,'\n\n').replace(/\n{3,}/g,'\n\n').trim()
}
/** Read one bounded DOCX XML part without extracting archive paths to the filesystem. */
async function wordDocument(buffer: Buffer): Promise<string> {
  const zip=await new Promise<yauzl.ZipFile>((resolve,reject)=>yauzl.fromBuffer(buffer,{lazyEntries:true,autoClose:false},(error,value)=>error||!value?reject(new Error('无法读取DOCX，请确认文件未加密且不是旧版DOC。')):resolve(value)))
  try{
    const entries=await new Promise<yauzl.Entry[]>((resolve,reject)=>{const items:yauzl.Entry[]=[];let size=0;zip.on('error',reject);zip.on('entry',entry=>{size+=entry.uncompressedSize;if(items.length>=10000||size>128*1024*1024||entry.uncompressedSize>32*1024*1024||/(?:^|\/)\.\.(?:\/|$)|\\/.test(entry.fileName)||(entry.generalPurposeBitFlag&1)){reject(new Error('DOCX内容过大、路径异常或已加密。'));return}items.push(entry);zip.readEntry()});zip.on('end',()=>resolve(items));zip.readEntry()})
    const entry=entries.find(e=>e.fileName==='word/document.xml');if(!entry)throw new Error('文件中缺少Word正文，无法导入。')
    const xml=await new Promise<string>((resolve,reject)=>zip.openReadStream(entry,(error,stream)=>{if(error||!stream){reject(new Error('Word正文读取失败。'));return}const parts:Buffer[]=[];let length=0;stream.on('data',(chunk:Buffer)=>{length+=chunk.length;if(length>32*1024*1024){stream.destroy(new Error('Word正文超过上限。'));return}parts.push(chunk)});stream.on('error',reject);stream.on('end',()=>{try{resolve(decodeNovelText(Buffer.concat(parts)).text)}catch(e){reject(e)}})}))
    // Import accepted main-body text; omit deleted revisions and drawing/textbox content.
    const clean=xml.replace(/<(?:\w+:)?(?:del|drawing|pict|txbxContent)\b[^>]*>[\s\S]*?<\/(?:\w+:)?(?:del|drawing|pict|txbxContent)\s*>/g,'')
    const paragraphs=[...clean.matchAll(/<(?:\w+:)?p\b[^>]*>([\s\S]*?)<\/(?:\w+:)?p\s*>/g)].map(m=>{
      const text=[...m[1].matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t\s*>|<(?:\w+:)?(tab|br|cr)\b[^>]*\/?\s*>/g)].map(x=>x[2]==='tab'?'\t':x[2]?'\n':entities(x[1])).join('')
      const heading=/<(?:\w+:)?pStyle\b[^>]*\b(?:\w+:)?val\s*=\s*["'](?:Heading|标题)[ _-]?([12])["']/i.exec(m[1])
      return heading&&text.trim()?('#'.repeat(Number(heading[1])))+' '+text:text
    })
    return paragraphs.join('\n\n')
  }finally{zip.close()}
}
export async function parseNovel(file: string): Promise<ImportedNovel> {
  if(fs.statSync(file).size>NOVEL_IMPORT_MAX_BYTES)throw new Error('单个小说文件最大支持100 MB。漫画EPUB请从“漫画藏书”导入。')
  const ext=path.extname(file).slice(1).toLowerCase(),title=path.basename(file,path.extname(file)).slice(0,160),buffer=fs.readFileSync(file)
  if(!novelExtensions.includes(ext))throw new Error('当前支持TXT、Markdown、EPUB、DOCX和HTML。PDF、扫描件与旧DOC请先转换。')
  let chapters:ImportedChapter[],warnings:string[]=[]
  if(ext==='epub'){
    try{chapters=await extractEpubChapters(buffer,{maxExtractedBytes:128*1024*1024});warnings.push('保留章节文字，阅读时显示可识别的本地插图与脚注。排版由文舟设置控制；不加载网络图片和原书脚本。单图限4MB、全书插图限16MB；SVG、音视频及无法定位的注释暂不转换。图片为主的漫画EPUB请从“漫画藏书”导入。')}
    catch(error){if(error instanceof EpubExtractionError)throw new Error(error.code==='EPUB_DRM_UNSUPPORTED'?'此EPUB正文受保护，当前无法导入。':error.code==='EPUB_EXPANSION_LIMIT'?'EPUB解压内容超过上限。':'EPUB目录或正文损坏，未导入。');throw error}
  }else{
    let text:string
    if(ext==='docx'){text=await wordDocument(buffer);warnings.push('提取Word主文档文字与一级/二级标题，暂不保留图片、脚注、批注和原版式。')}
    else{const decoded=decodeNovelText(buffer);text=decoded.text;if(decoded.encoding!=='UTF-8')warnings.push('按'+decoded.encoding+'解码，请核对预览。');if(ext==='html'||ext==='htm'){text=htmlText(text);warnings.push('只提取网页正文，不执行脚本、不加载网络资源。')}}
    const result=splitNovelText(text,title);chapters=result.chapters;warnings.push(...result.warnings)
  }
  if(!chapters.length||chapters.length>1000)throw new Error('单次导入需要1至1000章。')
  if(chapters.reduce((n,c)=>n+c.content.length,0)>10_000_000)throw new Error('导入正文请少于一千万字符。')
  return{title,format:ext.toUpperCase(),warnings,chapters:chapters.map(c=>({title:c.title.slice(0,160)||'未命名',content:c.content,...(c.role?{role:c.role}:{}),...(c.reading?{reading:c.reading}:{})}))}
}
