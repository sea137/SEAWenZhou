import {locateSource,textSource,type Annotation} from './knowledge-model'
import type {Chapter,Project} from './types'
const noteSeparator='\n\n—— 合并批注 ——\n\n'
export function mergedAnnotationNotes(notes:string[]){return [...new Set(notes.flatMap(note=>note.split(noteSeparator)).map(s=>s.trim()).filter(Boolean))].join(noteSeparator)}
export interface AnnotationGroup {annotation:Annotation;ids:string[]}
/** Group only verifiably overlapping source ranges. Reading never rewrites legacy records. */
export function annotationGroups(marks:readonly Annotation[],chapters:readonly Pick<Chapter,'id'|'body'>[]):AnnotationGroup[]{
 const bodies=new Map(chapters.map(c=>[c.id,c.body])),located=marks.filter(a=>!a.deletedAt).map((a,index)=>({a,index,pos:locateSource(a.source,bodies.get(a.source.chapterId))})),result:AnnotationGroup[]=[]
 const ordered=located.filter(v=>'from'in v.pos).sort((a,b)=>a.a.source.chapterId.localeCompare(b.a.source.chapterId)||('from'in a.pos?a.pos.from:0)-('from'in b.pos?b.pos.from:0))
 for(let i=0;i<ordered.length;){const first=ordered[i],members=[first];let from='from'in first.pos?first.pos.from:0,to='to'in first.pos?first.pos.to:0;i++
  while(i<ordered.length){const next=ordered[i];if(next.a.source.chapterId!==first.a.source.chapterId||!('from'in next.pos)||next.pos.from>=to)break;members.push(next);to=Math.max(to,next.pos.to);i++}
  const canonical=members.slice().sort((a,b)=>a.a.createdAt.localeCompare(b.a.createdAt)||a.index-b.index)[0].a,latest=members.slice().sort((a,b)=>b.a.updatedAt.localeCompare(a.a.updatedAt)||b.index-a.index)[0].a
  result.push({annotation:members.length===1?canonical:{...canonical,source:textSource(canonical.source.chapterId,bodies.get(canonical.source.chapterId)!,from,to),color:latest.color,style:latest.style,note:mergedAnnotationNotes(members.map(v=>v.a.note)),updatedAt:latest.updatedAt},ids:members.map(v=>v.a.id)})
 }
 for(const v of located)if(!('from'in v.pos))result.push({annotation:v.a,ids:[v.a.id]})
 return result
}
export function visibleAnnotations(project:Project){return annotationGroups(project.book.annotations??[],project.chapters).map(g=>g.annotation)}
