import path from 'node:path'
import {DOMParser,XMLSerializer} from '@xmldom/xmldom'
import type {EpubReading} from '../../src/wenzhou/epub-reading-model'
type Attrs=(source:string)=>Record<string,string>
/** Whitelisted data, never original HTML/CSS/scripts. Remote references are not fetched. */
export async function epubReading(document:string,documentPath:string,body:string,htmlText:(s:string)=>string,attrs:Attrs,readText:(p:string)=>Promise<string|null>,readImage:(p:string)=>Promise<string|null>):Promise<EpubReading|undefined>{
 const raw=/<(?:[\w-]+:)?body\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?body>/i.exec(document)?.[1]??document
 const images:EpubReading['images']=[],references:EpubReading['references']=[]
 const resolve=(href:string)=>{if(!href||/^(?:[a-z][\w+.-]*:|\/\/|\/)/i.test(href)||href.includes('\\'))return null;try{const p=path.posix.normalize(path.posix.join(path.posix.dirname(documentPath),decodeURIComponent(href.split(/[?#]/)[0]||path.posix.basename(documentPath))));return p.startsWith('../')||p==='..'?null:p}catch{return null}}
 for(const m of raw.matchAll(/<(?:img|image)\b([^>]*)>/gi)){if(images.length>=256)break;const a=attrs(m[1]),p=resolve(a.src||a['xlink:href']||a.href);if(!p)continue;const src=await readImage(p);if(src)images.push({offset:Math.min(body.length,htmlText(raw.slice(0,m.index)).length),src,alt:(a.alt||'原书插图').slice(0,500)})}
 const docs=new Map<string,ReturnType<DOMParser['parseFromString']>>()
 for(const m of raw.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)){
  if(references.length>=256)break
  const a=attrs(m[1]),href=a.href||'',hash=href.indexOf('#');if(hash<0)continue
  const p=resolve(href),label=htmlText(m[2]);if(!p||!label||label.length>500)continue
  const xml=p===documentPath?document:await readText(p);if(!xml)continue
  let doc=docs.get(p);try{if(!doc){doc=new DOMParser({xmlns:{epub:'http://www.idpf.org/2007/ops',xlink:'http://www.w3.org/1999/xlink'},onError:()=>{}}).parseFromString(xml,'text/html');docs.set(p,doc)}}catch{continue}
  let fragment:string;try{fragment=decodeURIComponent(href.slice(hash+1))}catch{continue}
  const target=[...Array.from(doc.getElementsByTagName('*'))].find(el=>el.getAttribute('id')===fragment||el.getAttribute('name')===fragment);if(!target)continue
  const semantics=(target.getAttribute('epub:type')||'')+' '+(target.getAttribute('role')||'')+' '+(target.getAttribute('class')||'')
  if(!/noteref|doc-noteref/i.test((a['epub:type']||'')+' '+(a.role||''))&&!/footnote|endnote|note/i.test(semantics+' '+fragment))continue
  const note=htmlText(new XMLSerializer().serializeToString(target)).slice(0,20000);if(!note)continue
  const estimated=htmlText(raw.slice(0,m.index)).length,from=body.indexOf(label,Math.max(0,estimated-2));if(from<0||Math.abs(from-estimated)>5)continue
  references.push({from,to:from+label.length,label,note})
 }
 return images.length||references.length?{body,images,references}:undefined
}
