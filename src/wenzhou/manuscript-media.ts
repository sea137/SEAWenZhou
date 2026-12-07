import {locateSource,type TextSource} from './knowledge-model'
export interface Illustration {id:string;offset:number;src:string;caption:string;width:number;deletedAt?:string}
export interface InkPoint {offset:number;x:number;y:number}
export interface InkStroke {id:string;source:TextSource;color:string;size:number;points:InkPoint[];createdAt:string;deletedAt?:string}
export type MediaMutation={kind:'illustration';chapterId:string;body:string;illustration:Illustration}|{kind:'ink-stroke';stroke:InkStroke}|{kind:'trash-ink-stroke'|'restore-ink-stroke';id:string}
export const inkColors=[{color:'#e95e64',name:'朱红'},{color:'#408ed0',name:'海蓝'},{color:'#42a47c',name:'青绿'},{color:'#a77bdb',name:'紫罗兰'}]
const id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
function finite(n:number,min:number,max:number){return typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max}
export function validateIllustrations(items:Illustration[]|undefined,body:string){
 if(items===undefined)return
 if(!Array.isArray(items)||items.length>100||new Set(items.map(i=>i.id)).size!==items.length)throw Error('插图数量或身份无效。')
 let bytes=0;for(const i of items){if(!i||!id.test(i.id)||!Number.isInteger(i.offset)||!finite(i.offset,0,body.length)||typeof i.caption!=='string'||i.caption.length>500||!finite(i.width,30,100)||typeof i.src!=='string'||!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(i.src)||i.src.length>6_000_000||i.deletedAt!==undefined&&typeof i.deletedAt!=='string')throw Error('插图数据无效，请使用本地 JPG、PNG、WebP 图片。');bytes+=i.src.length}
 if(bytes>32_000_000)throw Error('单章插图超过容量上限，请减少图片。')
}
/** Images keep paragraph positions as text is edited; bytes and captions are never embedded into prose. */
export function remapIllustrations(items:Illustration[]|undefined,before:string,after:string){
 if(!items||before===after)return items
 let prefix=0;while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++
 let suffix=0;while(suffix<before.length-prefix&&suffix<after.length-prefix&&before[before.length-1-suffix]===after[after.length-1-suffix])suffix++
 const oldEnd=before.length-suffix,newEnd=after.length-suffix
 return items.map(i=>({...i,offset:i.offset<=prefix?i.offset:i.offset>=oldEnd?i.offset+after.length-before.length:Math.min(newEnd,prefix+i.offset-prefix)}))
}
export function validateInk(items:InkStroke[]|undefined,chapterIds:string[]){
 if(items===undefined)return
 if(!Array.isArray(items)||items.length>2000||new Set(items.map(i=>i.id)).size!==items.length)throw Error('手绘笔迹数量或身份无效。')
 let total=0;for(const s of items){const a=s?.source;if(!s||!id.test(s.id)||!a||!chapterIds.includes(a.chapterId)||!Number.isInteger(a.from)||!Number.isInteger(a.to)||a.from<0||a.to<=a.from||a.to-a.from>20000||typeof a.quote!=='string'||a.quote.length!==a.to-a.from||typeof a.prefix!=='string'||a.prefix.length>32||typeof a.suffix!=='string'||a.suffix.length>32||!inkColors.some(c=>c.color===s.color)||!finite(s.size,.04,.3)||!Array.isArray(s.points)||s.points.length<2||s.points.length>512||typeof s.createdAt!=='string'||s.deletedAt!==undefined&&typeof s.deletedAt!=='string')throw Error('手绘笔迹数据无效。')
  for(const p of s.points)if(!Number.isInteger(p.offset)||p.offset<0||p.offset>=a.quote.length||!finite(p.x,-100,100)||!finite(p.y,-100,100))throw Error('手绘定位无效。')
  total+=s.points.length
 }
 if(total>200_000)throw Error('手绘笔迹过多，请先整理后继续。')
 if(new TextEncoder().encode(JSON.stringify(items)).length>16_000_000)throw Error('手绘笔迹超过容量上限，请先整理后继续。')
}
export function resolvedInk(items:InkStroke[]|undefined,chapterId:string,body:string){return(items||[]).filter(s=>!s.deletedAt&&s.source.chapterId===chapterId).flatMap(s=>{const pos=locateSource(s.source,body);return'from'in pos?[{...s,from:pos.from}]:[]})}
