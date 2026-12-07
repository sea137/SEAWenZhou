import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import type {DropCandidate,LibraryItem} from '../../src/wenzhou/types'
import type {ComicRecord} from '../../src/wenzhou/comic-model'
const key=(file:string)=>process.platform==='win32'?file.toLowerCase():file
export class DropImports{
 private grants=new Map<string,{file:string;stamp:string;kind:DropCandidate['kind'];expires:number}>()
 constructor(private originsFile:string,private write:(file:string,value:unknown)=>void){}
 private stamp(file:string){const s=fs.statSync(file);return s.isDirectory()?'folder':s.size+':'+s.mtimeMs}
 private origins():{file:string;stamp:string;id:string}[]{if(!fs.existsSync(this.originsFile))return[];const value=JSON.parse(fs.readFileSync(this.originsFile,'utf8'));if(!Array.isArray(value))throw Error('导入来源记录无效，请保留文件。');return value}
 register(input:string,books:LibraryItem[],comics:ComicRecord[]):DropCandidate{
  if(typeof input!=='string'||!path.isAbsolute(input))throw Error('请从文件管理器拖入本机文件。');const file=fs.realpathSync(input),s=fs.statSync(file),ext=path.extname(file).toLowerCase()
  if(s.isDirectory()&&path.parse(file).root===file)throw Error('请选择具体漫画文件夹，不要拖入整个磁盘。')
  const kind=s.isDirectory()||['.pdf','.zip','.cbz','.mobi','.azw'].includes(ext)?'comic':ext==='.epub'?'choose':['.txt','.md','.markdown','.docx','.html','.htm'].includes(ext)?'novel':null
  if(!kind||!s.isFile()&&!s.isDirectory())throw Error('暂不支持该格式。小说可用TXT、Markdown、EPUB、DOCX、HTML；漫画可用PDF、EPUB、MOBI、AZW、ZIP、CBZ或图片文件夹。')
  const stamp=this.stamp(file),token=randomUUID(),comic=comics.find(b=>!b.deletedAt&&key(b.source)===key(file)),origin=this.origins().find(o=>key(o.file)===key(file)&&o.stamp===stamp&&books.some(b=>b.id===o.id&&!b.deletedAt))
  for(const[id,g]of this.grants)if(g.expires<Date.now())this.grants.delete(id);if(this.grants.size>=100)this.grants.delete(this.grants.keys().next().value!)
  this.grants.set(token,{file,kind,stamp,expires:Date.now()+600000});return{token,name:path.basename(file),kind,...(comic?{duplicateId:comic.id,duplicateKind:'comic' as const}:origin?{duplicateId:origin.id,duplicateKind:'novel' as const}:{})}
 }
 resolve(token:string,kind:'novel'|'comic'){const grant=this.grants.get(token);if(!grant||grant.expires<Date.now())throw Error('拖入预览已过期，请重新拖入。');if(grant.kind!=='choose'&&grant.kind!==kind)throw Error('文件类型与导入方式不匹配。');if(this.stamp(grant.file)!==grant.stamp)throw Error('文件已变化，请重新拖入。');return grant.file}
 remember(file:string,id:string){const entry={file:fs.realpathSync(file),stamp:this.stamp(file),id},list=this.origins().filter(v=>key(v.file)!==key(entry.file));this.write(this.originsFile,[entry,...list].slice(0,1000))}
}
