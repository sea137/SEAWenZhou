import {inferChapterRole} from '../../src/wenzhou/chapter-titles'
import type {ImportReviewCommand} from '../../src/wenzhou/import-review-model'
import {validateEpubReading} from '../../src/wenzhou/epub-reading-model'
import type {ImportedChapter,ImportedNovel} from './novel-import'
/** Review changes only the pending import, never the source file or an existing book. */
export function reviewChapters(document:ImportedNovel,command:ImportReviewCommand):ImportedChapter[]{
 const chapters=document.chapters.slice()
 if(!command||typeof command!=='object'||!('index'in command)||!Number.isInteger(command.index)||command.index<0||command.index>=chapters.length)throw Error('校对章节不存在。')
 const index=command.index,c={...chapters[index],role:chapters[index].role||inferChapterRole(chapters[index].title,document.title,chapters[index].content)}
 if(command.kind==='rename'){if(typeof command.title!=='string'||!command.title.trim()||command.title.length>160)throw Error('章名需为1至160字。');chapters[index]={...c,title:command.title.trim()}}
 else if(command.kind==='role'){if(!['body','frontmatter','backmatter'].includes(command.role))throw Error('章节分类无效。');chapters[index]={...c,role:command.role}}
 else if(command.kind==='merge'){
  const next=chapters[index+1];if(!next)throw Error('末项不能向后合并。')
  const content=c.content+'\n\n'+next.content,offset=c.content.length+2,hasReading=Boolean(c.reading||next.reading)
  const reading=hasReading?{body:content,images:[...(c.reading?.images||[]),...(next.reading?.images||[]).map(i=>({...i,offset:i.offset+offset}))],references:[...(c.reading?.references||[]),...(next.reading?.references||[]).map(r=>({...r,from:r.from+offset,to:r.to+offset}))]}:undefined
  validateEpubReading(reading);chapters.splice(index,2,{...c,content,reading})
 }else if(command.kind==='split'){
  const at=command.offset;if(!Number.isInteger(at)||at<=0||at>=c.content.length||!c.content.slice(0,at).trim()||!c.content.slice(at).trim())throw Error('请在正文中间选择拆分位置。')
  if(chapters.length>=1000)throw Error('单次导入最多1000项。')
  if(c.reading?.references.some(r=>r.from<at&&r.to>at))throw Error('拆分点位于脚注标记中，请移动到标记之外。')
  if(/[\uD800-\uDBFF]/.test(c.content[at-1])&&/[\uDC00-\uDFFF]/.test(c.content[at]))throw Error('请将拆分点移到完整字符之后。')
  const half=(start:number,end:number):ImportedChapter['reading']=>c.reading?{body:c.content.slice(start,end),images:c.reading.images.filter(i=>i.offset>=start&&(i.offset<end||end===c.content.length&&i.offset===end)).map(i=>({...i,offset:i.offset-start})),references:c.reading.references.filter(r=>r.from>=start&&r.to<=end).map(r=>({...r,from:r.from-start,to:r.to-start}))}:undefined
  const left=half(0,at),right=half(at,c.content.length);validateEpubReading(left);validateEpubReading(right)
  chapters.splice(index,1,{...c,content:c.content.slice(0,at),reading:left},{...c,title:(c.title.slice(0,154)+'（续）').slice(0,160),content:c.content.slice(at),reading:right})
 }else if(command.kind!=='select')throw Error('未知目录校对操作。')
 return chapters
}
