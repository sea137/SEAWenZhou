import type {ReadingPosition} from './types'
import {capturePagePosition,restorePagePosition} from './reading-pages'
import {locateSource,textSource} from './knowledge-model'
function textPoint(p:Element,offset:number):[Node,number]|null{
 const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);let node:Node|null,left=offset
 while((node=walker.nextNode())){const n=node.textContent?.length||0;if(left<=n)return[node,left];left-=n}return null
}
/** Capture a visible text location. Ratios remain a fallback for legacy or changed text. */
export function captureReadingPosition(el:HTMLElement,chapter:{id:string;body:string}):ReadingPosition{
 if(el.dataset.layout&&el.dataset.layout!=='scroll')return capturePagePosition(el,chapter)
 const box=el.getBoundingClientRect(),ratio=Math.max(0,Math.min(1,el.scrollTop/Math.max(1,el.scrollHeight-el.clientHeight))),position:ReadingPosition={chapterId:chapter.id,ratio}
 const paragraphs=[...el.querySelectorAll<HTMLElement>('.reader-prose p[data-source-start]')];let low=0,high=paragraphs.length;while(low<high){const middle=(low+high)>>>1;if(paragraphs[middle].getBoundingClientRect().bottom<=box.top+2)low=middle+1;else high=middle}const p=paragraphs.slice(low).find(p=>p.textContent?.trim())
 if(!p)return position
 let local=0;const rect=p.getBoundingClientRect()
 if(rect.top<box.top){const caret=document.caretRangeFromPoint(Math.max(box.left+12,rect.left+12),box.top+4);if(caret&&p.contains(caret.startContainer)){const range=document.createRange();range.selectNodeContents(p);range.setEnd(caret.startContainer,caret.startOffset);local=range.toString().length}}
 const start=Number(p.dataset.sourceStart)+local,end=Math.min(start+40,chapter.body.length)
 if(start>=end)return position
 const point=textPoint(p,local),range=document.createRange();if(point){range.setStart(...point);range.collapse(true)}
 position.anchor=textSource(chapter.id,chapter.body,start,end);position.anchorTop=Math.max(-100,Math.min(el.clientHeight,point?range.getBoundingClientRect().top-box.top:rect.top-box.top));return position
}
export function restoreReadingPosition(el:HTMLElement,body:string,position:ReadingPosition){
 if(el.dataset.layout&&el.dataset.layout!=='scroll'){restorePagePosition(el,body,position);return}
 if(position.anchor){const found=locateSource(position.anchor,body);if('from'in found){const p=[...el.querySelectorAll<HTMLElement>('.reader-prose p[data-source-start]')].reverse().find(p=>Number(p.dataset.sourceStart)<=found.from),point=p&&textPoint(p,found.from-Number(p.dataset.sourceStart));if(point){const range=document.createRange();range.setStart(...point);range.collapse(true);el.scrollTop+=range.getBoundingClientRect().top-el.getBoundingClientRect().top-(position.anchorTop??0);return}}}
 el.scrollTop=position.ratio*Math.max(0,el.scrollHeight-el.clientHeight)
}
