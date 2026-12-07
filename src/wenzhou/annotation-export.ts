import {annotationColors,annotationColorLabel,locateSource} from './knowledge-model'
import {visibleAnnotations} from './annotation-overlap'
import {chapterLabel,type Project,type ColorLabels} from './types'
export function exportAnnotations(project:Project,format:'md'|'json',filter:{color?:string;query?:string;chapterId?:string}={},labels:ColorLabels={}){
 if(!['md','json'].includes(format)||filter.query!==undefined&&(typeof filter.query!=='string'||filter.query.length>10000)||filter.color&&filter.color!=='all'&&!Object.hasOwn(annotationColors,filter.color))throw Error('批注导出设置无效。')
 if(filter.chapterId!==undefined&&!/^[a-f0-9-]{36}$/i.test(filter.chapterId))throw Error('批注章节筛选无效。')
 const marks=visibleAnnotations(project).filter(a=>(!filter.chapterId||a.source.chapterId===filter.chapterId)&&(!filter.color||filter.color==='all'||a.color===filter.color)&&(!filter.query||(a.note+' '+a.source.quote).toLocaleLowerCase().includes(filter.query.trim().toLocaleLowerCase()))).sort((a,b)=>project.book.chapterIds.indexOf(a.source.chapterId)-project.book.chapterIds.indexOf(b.source.chapterId)||a.source.from-b.source.from)
 if(!marks.length)throw Error('没有符合筛选条件的批注。')
 const annotations=marks.map(a=>{const chapter=project.chapters.find(c=>c.id===a.source.chapterId&&!c.deletedAt);return{...a,colorName:annotationColorLabel(a.color,labels),colorPurpose:labels[a.color]||'',chapterTitle:chapter?chapterLabel(project,chapter):'章节已删除',sourceStatus:chapter&&'from'in locateSource(a.source,chapter.body)?'可定位':'原文已变动或删除'}})
 if(format==='json')return JSON.stringify({format:'wenzhou-annotations',version:1,book:{id:project.book.id,title:project.book.title,author:project.book.author},annotations},null,2)
 const safe=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/([\\`*_[\]#])/g,'\\$1')
 return '# '+safe(project.book.title)+' · 批注摘录\n\n作者：'+safe(project.book.author)+'\n\n共 '+annotations.length+' 条批注\n\n'+annotations.map((a,i)=>'## '+(i+1)+'. '+safe(a.chapterTitle)+'\n\n'+a.colorName+' · '+(a.style==='highlight'?'荧光笔':'下划线')+' · '+a.sourceStatus+'\n\n'+safe(a.source.quote).split('\n').map(s=>'> '+s).join('\n')+'\n\n'+(a.note?'批注：'+safe(a.note):'未填写备注')+'\n\n记录时间：'+a.createdAt+'\n').join('\n---\n\n')
}
