/** Shared definitions for saved excerpts, annotations and their original text anchors. */
export const annotationColors = {
  yellow:{name:'黄色',ink:'#886411',fill:'#eed16b'}, green:{name:'绿色',ink:'#26734d',fill:'#85c7a1'},
  blue:{name:'蓝色',ink:'#286b9c',fill:'#88bce7'}, purple:{name:'紫色',ink:'#7954a2',fill:'#bea2df'},
  orange:{name:'橙色',ink:'#a35927',fill:'#eeb37e'}, red:{name:'红色',ink:'#b04550',fill:'#e69da4'},
} as const
export type AnnotationColor = keyof typeof annotationColors
export function annotationColorLabel(color:AnnotationColor,labels:Partial<Record<AnnotationColor,string>>={}){const purpose=labels[color]?.trim();return purpose?purpose+' · '+annotationColors[color].name:annotationColors[color].name}
export interface TextSource { chapterId:string; from:number; to:number; quote:string; prefix:string; suffix:string }
export interface Annotation { id:string; source:TextSource; color:AnnotationColor; style:'highlight'|'underline'; note:string; createdAt:string; updatedAt:string; deletedAt?:string }
export interface KnowledgeFact {id:string;label:string;value:string;source?:TextSource;visibility:'author'|'source';createdAt:string;updatedAt:string;deletedAt?:string}
export interface KnowledgeItem { id:string; title:string; category:string; body:string; tags:string[]; aliases:string[]; personIds:string[]; image:string; source?:TextSource;facts?:KnowledgeFact[];readingName?:string; createdAt:string; updatedAt:string; deletedAt?:string }
export type KnowledgeMutation = {kind:'annotation';annotation:Annotation}|{kind:'knowledge';item:KnowledgeItem}|{kind:'knowledge-fact';itemId:string;fact:KnowledgeFact;expectedUpdatedAt?:string}|{kind:'trash-knowledge-fact'|'restore-knowledge-fact';itemId:string;id:string;expectedUpdatedAt?:string}|{kind:'trash-annotation'|'restore-annotation'|'trash-knowledge'|'restore-knowledge';id:string}
export const materialCategories=['人物','外貌','服装','地点','组织','物品','时间','事件','摘录']
export function textSource(chapterId:string,body:string,from:number,to:number):TextSource {
  return {chapterId,from,to,quote:body.slice(from,to),prefix:body.slice(Math.max(0,from-32),from),suffix:body.slice(to,to+32)}
}
export function locateSource(source:TextSource,body:string|undefined):{from:number;to:number;status:'exact'|'moved'}|{status:'missing'|'ambiguous'} {
  if(body===undefined||!source.quote)return {status:'missing'}
  // Context also matters at the old offset: identical passages may have shifted.
  const context=(from:number)=>body.slice(Math.max(0,from-source.prefix.length),from)===source.prefix&&body.slice(from+source.quote.length,from+source.quote.length+source.suffix.length)===source.suffix
  if(body.slice(source.from,source.to)===source.quote&&context(source.from))return {from:source.from,to:source.to,status:'exact'}
  const hits:number[]=[];let start=0,at=0
  while((at=body.indexOf(source.quote,start))>=0){hits.push(at);start=at+1;if(hits.length>1000)return {status:'ambiguous'}}
  const contextual=hits.filter(context),matches=contextual.length===1?contextual:hits
  if(matches.length!==1)return {status:matches.length?'ambiguous':'missing'}
  return {from:matches[0],to:matches[0]+source.quote.length,status:matches[0]===source.from?'exact':'moved'}
}
export function annotationForSelection(marks:Annotation[],source:TextSource,body:string,color:AnnotationColor,style:Annotation['style']):Annotation{
  const old=marks.find(a=>{if(a.deletedAt||a.source.chapterId!==source.chapterId)return false;const p=locateSource(a.source,body);return 'from'in p&&p.from===source.from&&p.to===source.to})
  return {...(old||{id:crypto.randomUUID(),note:'',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}),source,color,style}
}
/** Split a line at all annotation/search boundaries; overlapping annotations remain independent. */
export function annotatedSegments(text:string,start:number,marks:{id:string;from:number;to:number}[],search?:{from:number;to:number}) {
  const end=start+text.length,active=marks.filter(a=>a.from<end&&a.to>start),points=new Set([start,end])
  for(const a of [...active,...(search?[search]:[])])if(a.from<end&&a.to>start){points.add(Math.max(start,a.from));points.add(Math.min(end,a.to))}
  const cuts=[...points].sort((a,b)=>a-b)
  return cuts.slice(0,-1).map((from,i)=>({text:text.slice(from-start,cuts[i+1]-start),ids:active.filter(a=>a.from<cuts[i+1]&&a.to>from).map(a=>a.id),search:Boolean(search&&search.from<cuts[i+1]&&search.to>from)}))
}
