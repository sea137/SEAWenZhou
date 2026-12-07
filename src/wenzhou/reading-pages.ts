import type {ReadingPosition} from './types'
import {locateSource,textSource} from './knowledge-model'
export type ReadingLayout='scroll'|'single'|'double'
export function pageInfo(el:HTMLElement){return{index:Number(el.dataset.pageIndex||0),count:Number(el.dataset.pageCount||1),columns:Number(el.dataset.pageColumns||1),pages:Number(el.dataset.physicalPages||1)}}
export function setReadingPage(el:HTMLElement,index:number){const info=pageInfo(el),next=Math.max(0,Math.min(info.count-1,Math.round(index))),paper=el.querySelector<HTMLElement>('.reader-paper');el.dataset.pageIndex=String(next);if(paper)paper.style.transform=el.dataset.layout==='scroll'?'':`translateX(${-next*Number(el.dataset.pageStep||0)}px)`;return next}
export function configureReadingPages(el:HTMLElement){const paper=el.querySelector<HTMLElement>('.reader-paper');if(!paper)return
 if(!el.dataset.layout||el.dataset.layout==='scroll'){paper.style.height='';paper.style.columnCount='';paper.style.transform='';paper.style.setProperty('--page-height','none');el.dataset.pageCount='1';el.dataset.pageIndex='0';return}
 const columns=el.dataset.layout==='double'&&el.clientWidth>=820?2:1,style=getComputedStyle(el),height=Math.max(80,el.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom));paper.style.height=height+'px';paper.style.columnCount=String(columns);paper.style.setProperty('--page-height',height+'px');el.dataset.pageColumns=String(columns);el.dataset.pageStep=String(paper.clientWidth+40);const columnWidth=(paper.clientWidth-40*(columns-1))/columns,pages=Math.max(1,Math.ceil((paper.scrollWidth+39)/(columnWidth+40)));el.dataset.physicalPages=String(pages);el.dataset.pageCount=String(Math.ceil(pages/columns));setReadingPage(el,pageInfo(el).index)
}
/** UI progress follows original text, independent of column count and illustration height. */
export function readingProgress(el:HTMLElement,body:string,position:ReadingPosition){
 const info=pageInfo(el),paged=el.dataset.layout&&el.dataset.layout!=='scroll'
 if(paged&&info.count>1&&info.index===info.count-1||!paged&&el.scrollTop>0&&el.scrollTop>=el.scrollHeight-el.clientHeight-2)return 1
 return Math.max(0,Math.min(1,position.anchor&&body.length?position.anchor.from/body.length:position.ratio))
}
function point(p:Element,offset:number){const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);let n:Node|null,left=offset;while((n=walker.nextNode())){const len=n.textContent?.length||0;if(left<=len)return{node:n,offset:left};left-=len}return null}
function rect(p:Element,offset:number){const a=point(p,offset);if(!a)return null;const r=document.createRange();r.setStart(a.node,a.offset);r.setEnd(a.node,Math.min(a.offset+1,a.node.textContent?.length||0));return r.getBoundingClientRect()}
export function capturePagePosition(el:HTMLElement,chapter:{id:string;body:string}):ReadingPosition{
 const info=pageInfo(el),position:ReadingPosition={chapterId:chapter.id,ratio:info.count>1?info.index/(info.count-1):0},box=el.getBoundingClientRect(),left=box.left+parseFloat(getComputedStyle(el).paddingLeft)
 const paragraphs=[...el.querySelectorAll<HTMLElement>('.reader-prose p[data-source-start]')],p=paragraphs.find(p=>p.textContent?.trim()&&[...p.getClientRects()].some(r=>r.right>left+1&&r.left<box.right-5));if(!p)return position
 let low=0,high=p.textContent?.length||0;while(low<high){const mid=(low+high)>>>1,r=rect(p,mid);if(r&&r.right<left+1)low=mid+1;else high=mid}
 const from=Number(p.dataset.sourceStart)+low,to=Math.min(from+40,chapter.body.length);if(from<to)position.anchor=textSource(chapter.id,chapter.body,from,to);position.anchorTop=0;return position
}
export function restorePagePosition(el:HTMLElement,body:string,position:ReadingPosition){const info=pageInfo(el),paper=el.querySelector<HTMLElement>('.reader-paper');if(paper&&position.anchor){const found=locateSource(position.anchor,body);if('from'in found){const p=[...el.querySelectorAll<HTMLElement>('.reader-prose p[data-source-start]')].reverse().find(p=>Number(p.dataset.sourceStart)<=found.from),r=p&&rect(p,found.from-Number(p.dataset.sourceStart));if(r){const columnWidth=(paper.clientWidth-40*(info.columns-1))/info.columns,column=Math.max(0,Math.floor((r.left-paper.getBoundingClientRect().left+1)/(columnWidth+40)));setReadingPage(el,Math.floor(column/info.columns));return}}}setReadingPage(el,position.ratio*(info.count-1))}
