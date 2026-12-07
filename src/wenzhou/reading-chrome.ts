import {useEffect,useRef,useState} from 'react'
/** Hide only when pointer and keyboard focus are in prose; menus and dialogs keep controls available. */
export function useReadingChrome(enabled:boolean,blocked:boolean){
 const root=useRef<HTMLElement>(null),[quiet,setQuiet]=useState(false),last=useRef(0)
 useEffect(()=>{
  const el=root.current;if(!el||!enabled||blocked){setQuiet(false);return}
  let timer:ReturnType<typeof setTimeout>|undefined
  const protectedFocus=()=>Boolean(document.querySelector('dialog[open],.wz-select-menu')||el.querySelector('details[open],.reader-toolbar:focus-within,.reader-progress:focus-within,.reader-page-controls:focus-within')||window.getSelection()?.toString())
  const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!protectedFocus())setQuiet(true)},2600)}
  const show=()=>{setQuiet(false);arm()}
  const move=(e:PointerEvent)=>{const box=el.getBoundingClientRect();if(e.clientY<box.top+80||e.clientY>box.bottom-70){show();return}if(performance.now()-last.current>150){last.current=performance.now();show()}}
  const scroll=()=>{arm()}
  el.addEventListener('pointermove',move);el.addEventListener('focusin',show);el.addEventListener('keydown',show);el.addEventListener('pointerdown',show);el.addEventListener('scroll',scroll,true);arm()
  return()=>{clearTimeout(timer);el.removeEventListener('pointermove',move);el.removeEventListener('focusin',show);el.removeEventListener('keydown',show);el.removeEventListener('pointerdown',show);el.removeEventListener('scroll',scroll,true)}
 },[enabled,blocked])
 return{root,quiet:enabled&&!blocked&&quiet,reveal:()=>setQuiet(false)}
}
