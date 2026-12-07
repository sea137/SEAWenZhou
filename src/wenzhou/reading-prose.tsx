import {useReaderContext} from './reader-context'
import {Fragment,useMemo,useRef,type ReactNode} from 'react'
import {annotatedSegments,annotationColors,annotationColorLabel,type Annotation} from './knowledge-model'
import type {Chapter} from './types'
import type {EpubImage,EpubReference} from './epub-reading-model'
import type {useAnnotationHover} from './annotation-hover'
export function ReadingProse({chapter,resolved,jump,hover,onImage,onNote}:{chapter:Chapter;resolved:(Annotation&{from:number;to:number})[];jump?:{from:number;to:number};hover:ReturnType<typeof useAnnotationHover>;onImage:(image:EpubImage)=>void;onNote:(ref:EpubReference)=>void}){
 const reader=useReaderContext()
 const callbacks=useRef({hover,onImage,onNote});callbacks.current={hover,onImage,onNote}
 const colorLabels=reader?.colorLabels
 return useMemo(()=>{
 const edition=chapter.reading?.body===chapter.body?chapter.reading:undefined,images=[...(edition?.images??[]),...(chapter.illustrations||[]).filter(i=>!i.deletedAt).map(i=>({offset:i.offset,src:i.src,alt:i.caption||'章节插图',width:i.width}))].sort((a,b)=>a.offset-b.offset),refs=edition?.references??[];let offset=0,imageIndex=0
 const figure=(image:EpubImage&{width?:number},i:number)=><figure style={image.width?{'--illustration-width':image.width+'%'} as React.CSSProperties:undefined} className={image.width?'reader-figure authored-illustration':'reader-figure'} key={'image-'+i}><button aria-label={'查看插图 '+image.alt} onClick={()=>callbacks.current.onImage(image)}><img src={image.src} alt={image.alt}/></button>{image.alt!=='原书插图'&&<figcaption>{image.alt}</figcaption>}</figure>
 const blocks:ReactNode[]=chapter.body.split('\n').map((text,i)=>{const start=offset;offset+=text.length+1;const before:ReactNode[]=[],after:ReactNode[]=[];while(imageIndex<images.length&&images[imageIndex].offset<=start){before.push(figure(images[imageIndex],imageIndex));imageIndex++}
  let local=start;const content=annotatedSegments(text,start,resolved,jump).map((segment,j)=>{const from=local;local+=segment.text.length;const mark=segment.ids.length?resolved.find(a=>a.id===segment.ids.at(-1)):undefined,links=refs.filter(r=>r.from>=from&&r.to<=local);let pos=from;const children:ReactNode[]=[];for(const r of links){if(r.from>pos)children.push(chapter.body.slice(pos,r.from));children.push(<button key={r.from} className="reader-footnote" aria-label={'脚注 '+r.label} onClick={e=>{e.stopPropagation();callbacks.current.onNote(r)}}>{r.label}</button>);pos=r.to}children.push(chapter.body.slice(pos,local));return mark?<mark key={j} tabIndex={0} role="button" aria-label={annotationColorLabel(mark.color,colorLabels)+'标注：'+(mark.note||'查看批注')} data-annotation-id={mark.id} data-annotation-ids={segment.ids.join(',')} className={'reader-annotation '+mark.style+(segment.search?' reader-match':'')} style={{'--mark-fill':annotationColors[mark.color].fill} as React.CSSProperties} onMouseEnter={e=>callbacks.current.hover.show(mark.id,e.currentTarget)} onMouseLeave={()=>callbacks.current.hover.hide()} onFocus={e=>callbacks.current.hover.show(mark.id,e.currentTarget)} onBlur={()=>callbacks.current.hover.hide()} onKeyDown={e=>{if(e.key==='Enter')callbacks.current.hover.show(mark.id,e.currentTarget)}}>{children}</mark>:segment.search?<mark key={j} className="reader-match">{children}</mark>:<Fragment key={j}>{children}</Fragment>})
  while(imageIndex<images.length&&images[imageIndex].offset<offset){after.push(figure(images[imageIndex],imageIndex));imageIndex++}
  return <Fragment key={i}>{before}<p data-source-start={start} className={text.trim()?'':'reader-blank'}>{content}</p>{after}</Fragment>
 });while(imageIndex<images.length){blocks.push(figure(images[imageIndex],imageIndex));imageIndex++}return <>{blocks}</>
 },[chapter.body,chapter.reading,chapter.illustrations,resolved,jump?.from,jump?.to,JSON.stringify(colorLabels)])
}
