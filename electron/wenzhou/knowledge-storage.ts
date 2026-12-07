import type { Book,Chapter } from '../../src/wenzhou/types'
import {annotationGroups} from '../../src/wenzhou/annotation-overlap'
import { annotationColors, locateSource, type Annotation,type KnowledgeItem,type KnowledgeFact,type KnowledgeMutation,type TextSource,textSource } from '../../src/wenzhou/knowledge-model'
const fail=(message:string):never=>{throw new Error(message)}
const id=(v:unknown)=>{if(typeof v!=='string'||!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v))fail('资料身份无效。')}
const text=(v:unknown,max:number)=>{if(typeof v!=='string'||v.length>max)fail('资料文字无效或过长。')}
function base(v:{id:string;createdAt:string;updatedAt:string;deletedAt?:string}){if(!v)fail('资料无效。');id(v.id);text(v.createdAt,50);text(v.updatedAt,50);if(v.deletedAt!==undefined)text(v.deletedAt,50)}
export function validateSource(v:TextSource){if(!v)fail('原文出处无效。');id(v.chapterId);if(!Number.isSafeInteger(v.from)||!Number.isSafeInteger(v.to)||v.from<0||v.to<=v.from||v.to-v.from>20000)fail('选文范围无效，请少于两万字。');text(v.quote,20000);text(v.prefix,32);text(v.suffix,32);if(v.quote.length!==v.to-v.from)fail('选文长度与出处不一致。')}
function annotation(v:Annotation){base(v);validateSource(v.source);if(!Object.hasOwn(annotationColors,v.color)||!['highlight','underline'].includes(v.style))fail('标注颜色或样式无效。');text(v.note,20000)}
function fact(v:KnowledgeFact){base(v);text(v.label,40);text(v.value,10000);if(!v.label.trim()||!v.value.trim())fail('请填写信息字段和内容。');if(!['author','source'].includes(v.visibility))fail('信息可见范围无效。');if(v.source)validateSource(v.source);if(v.visibility==='source'&&!v.source)fail('向读者展示的信息需要原文出处。')}
function item(v:KnowledgeItem){base(v);text(v.title,160);text(v.category,40);if(!v.title.trim()||!v.category.trim())fail('请填写资料名称与分类。');text(v.body,100000);for(const key of ['tags','aliases','personIds'] as const){if(!Array.isArray(v[key])||v[key].length>100)fail('资料标签或关联过多。');v[key].forEach(x=>key==='personIds'?id(x):text(x,160))}text(v.image,1500000);if(v.image&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v.image))fail('请通过本地选择器导入资料图片。');if(v.source)validateSource(v.source);if(v.readingName!==undefined){text(v.readingName,80);if(v.readingName&&!v.readingName.trim())fail('阅读显示名无效。')}if(v.facts!==undefined){if(!Array.isArray(v.facts)||v.facts.length>200)fail('每条资料最多200条信息（含已回收）。');if(new Set(v.facts.map(f=>f.id)).size!==v.facts.length)fail('信息身份重复。');for(const f of v.facts)fact(f)}}
export function validateKnowledge(book:Book){if(Buffer.byteLength(JSON.stringify([book.annotations,book.knowledge]),'utf8')>40000000)fail('资料与批注超过40 MB，请减少图片或资料。');for(const [list,check] of [[book.annotations,annotation],[book.knowledge,item]] as const){if(list===undefined)continue;if(!Array.isArray(list)||list.length>3000)fail('每部作品最多保存3000条批注或资料。');if(new Set(list.map(v=>v.id)).size!==list.length)fail('资料身份重复。');for(const v of list)check(v as Annotation&KnowledgeItem)}}
export function mutateKnowledge(book:Book,chapters:Chapter[],mutation:KnowledgeMutation):boolean {
  if(mutation.kind==='knowledge-fact'||mutation.kind==='trash-knowledge-fact'||mutation.kind==='restore-knowledge-fact'){
    id(mutation.itemId);const owner=book.knowledge?.find(i=>i.id===mutation.itemId&&!i.deletedAt);if(!owner)fail('资料不存在或已回收。')
    const ownerItem=owner!,collection=ownerItem.facts||[],factId=mutation.kind==='knowledge-fact'?mutation.fact?.id:mutation.id;id(factId)
    const old=collection.find(f=>f.id===factId),stamp=new Date(Math.max(Date.now(),(Date.parse(collection.find(f=>f.id===factId)?.updatedAt||'')||0)+1)).toISOString()
    if(mutation.expectedUpdatedAt!==undefined&&old?.updatedAt!==mutation.expectedUpdatedAt)fail('这条信息已被修改，请重新打开后编辑。')
    if(mutation.kind==='knowledge-fact'){
      fact(mutation.fact);if(old?.deletedAt)fail('信息已回收，请先恢复。')
      const incoming={...mutation.fact,createdAt:old?.createdAt||stamp,updatedAt:stamp};delete incoming.deletedAt
      if(incoming.source){const c=chapters.find(c=>c.id===incoming.source!.chapterId&&!c.deletedAt),position=locateSource(incoming.source,c?.body);if(!c||!('from'in position))fail('原文已变化或有多个匹配，请重新选择出处。');if(c&&'from'in position)incoming.source=textSource(c.id,c.body,position.from,position.to)}
      if(!old&&collection.length>=200)fail('每条资料最多200条信息（含已回收）。')
      ownerItem.facts=old?collection.map(f=>f.id===factId?incoming:f):[...collection,incoming]
    }else{
      if(!old)fail('信息不存在。');ownerItem.facts=collection.map(f=>{if(f.id!==factId)return f;const next={...f,updatedAt:stamp};if(mutation.kind==='trash-knowledge-fact')next.deletedAt=stamp;else delete next.deletedAt;return next})
    }
    ownerItem.updatedAt=stamp;return true
  }
  if(mutation.kind==='annotation'||mutation.kind==='knowledge'){
    const incoming=mutation.kind==='annotation'?mutation.annotation:mutation.item,collection=mutation.kind==='annotation'?(book.annotations??=[]):(book.knowledge??=[])
    if(mutation.kind==='annotation')annotation(mutation.annotation);else item(mutation.item)
    let old=collection.find(v=>v.id===incoming.id);if(mutation.kind==='knowledge'&&!old&&mutation.item.facts?.length)fail('请先建立资料，再逐条添加信息。');const source=incoming.source
    if(source&&JSON.stringify(old?.source)!==JSON.stringify(source)){validateSource(source);const chapter=chapters.find(c=>c.id===source.chapterId&&!c.deletedAt);if(!chapter||chapter.body.slice(source.from,source.to)!==source.quote)fail('原文已变化，请重新选择这段文字。')}
    if(mutation.kind==='annotation'&&!old){const body=chapters.find(c=>c.id===source?.chapterId)?.body;old=book.annotations?.find(a=>{if(a.deletedAt||a.source.chapterId!==source?.chapterId)return false;const pos=locateSource(a.source,body);return 'from'in pos&&pos.from===source.from&&pos.to===source.to})}
    if(mutation.kind==='knowledge'&&mutation.item.personIds.some(id=>!book.people.some(p=>p.id===id)))fail('关联人物不存在。')
    const stamp=new Date().toISOString(),value={...incoming,...(old?{id:old.id}:{}),...(mutation.kind==='annotation'&&old&&incoming.id!==old.id&&!mutation.annotation.note?{note:(old as Annotation).note}:{}),createdAt:old?.createdAt||stamp,updatedAt:stamp};const index=collection.findIndex(v=>v.id===value.id)
    if(mutation.kind==='annotation'){
      const active={...value} as Annotation;delete active.deletedAt
      const group=annotationGroups([...(book.annotations??[]).filter(a=>a.id!==active.id),active],chapters).find(g=>g.ids.includes(active.id))!
      const merged={...group.annotation,color:active.color,style:active.style,updatedAt:stamp};annotation(merged)
      for(const a of book.annotations??[])if(group.ids.includes(a.id)&&a.id!==merged.id)a.deletedAt=stamp
      const at=book.annotations!.findIndex(a=>a.id===merged.id);if(at<0)book.annotations!.push(merged);else book.annotations![at]=merged
      return true
    }
    if(mutation.kind==='knowledge'&&old){const stored=old as KnowledgeItem;if(stored.facts)(value as KnowledgeItem).facts=stored.facts;else delete (value as KnowledgeItem).facts}
    if(index<0)collection.push(value as Annotation&KnowledgeItem);else collection[index]=value as Annotation&KnowledgeItem
    return true
  }
  if(['trash-annotation','restore-annotation','trash-knowledge','restore-knowledge'].includes(mutation.kind)&&'id'in mutation){const list=mutation.kind.endsWith('annotation')?book.annotations:book.knowledge,v=list?.find(v=>v.id===mutation.id);if(!v)return fail('资料不存在。');if(mutation.kind==='restore-annotation'){const restored={...v} as Annotation;delete restored.deletedAt;return mutateKnowledge(book,chapters,{kind:'annotation',annotation:restored})}if(mutation.kind==='trash-annotation'){const group=annotationGroups(book.annotations??[],chapters).find(g=>g.ids.includes(v.id)),stamp=new Date().toISOString();for(const a of book.annotations??[])if(a.id===v.id||group?.ids.includes(a.id))a.deletedAt=stamp;return true}if(mutation.kind.startsWith('trash'))v.deletedAt=new Date().toISOString();else delete v.deletedAt;return true}
  return false
}
