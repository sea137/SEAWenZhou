import {WritingLookup} from './writing-lookup'
import {useEffect,useMemo,useState,useRef} from 'react'
import {visibleAnnotations} from './annotation-overlap'
import {annotationDeletedEvent} from './annotation-selection'
import {Decoration,EditorView,ViewPlugin,type DecorationSet,type ViewUpdate} from '@codemirror/view'
import {annotationColors,locateSource,textSource,annotationForSelection,annotatedSegments,type Annotation,type AnnotationColor,type TextSource} from './knowledge-model'
import {AnnotationEditor,KnowledgeEditor} from './knowledge'
import {SelectionActions} from './reader-annotations'
import {AnnotationHover,useAnnotationHover,type PopupAnchor} from './annotation-hover'
import type {Chapter} from './types'
import type {Workspace} from './workspace'

export function useWritingAnnotations(w:Workspace,chapter:Chapter,onAi?:(task:'润色'|'校对'|'更多',view:EditorView)=>void){
 const [lookup,setLookup]=useState<string|null>(null)
 const [source,setSource]=useState<TextSource|null>(null),[anchor,setAnchor]=useState<PopupAnchor|null>(null),[color,setColor]=useState<AnnotationColor>('yellow'),[style,setStyle]=useState<Annotation['style']>('highlight'),[editing,setEditing]=useState<Annotation|null>(null),[material,setMaterial]=useState<TextSource|null>(null),hover=useAnnotationHover(),viewRef=useRef<EditorView|null>(null),marks=useMemo(()=>visibleAnnotations(w.project!),[w.project!.book.annotations,w.project!.chapters])
 useEffect(()=>{const clear=(e:Event)=>{if((e as CustomEvent).detail.bookId!==w.project!.book.id)return;setSource(null);hover.close();const view=viewRef.current;if(view&&!view.state.selection.main.empty)view.dispatch({selection:{anchor:view.state.selection.main.head}})};window.addEventListener(annotationDeletedEvent,clear);return()=>window.removeEventListener(annotationDeletedEvent,clear)},[w.project!.book.id,chapter.id])
 useEffect(()=>{setSource(null);hover.close()},[chapter.id])
 const measureKey = useRef({})
 const measureSelection = (view: EditorView) => {
  const range = view.state.selection.main
  view.requestMeasure({
   key: measureKey.current,
   read: current => {
    if (range.empty || current.state.selection.main.to !== range.to) return null
    const bounds = current.dom.closest('.manuscript-scroll')?.getBoundingClientRect()
    const point = current.coordsAtPos(range.to)
    return point && (!bounds || (point.bottom > bounds.top && point.top < bounds.bottom))
     ? { left: point.left, top: point.top, bottom: point.bottom }
     : null
   },
   write: next => setAnchor(previous => previous && next && previous.left === next.left && previous.top === next.top && previous.bottom === next.bottom ? previous : next),
  })
 }
 const capture = (view: EditorView) => {
  viewRef.current = view
  const range = view.state.selection.main
  if (range.empty || range.to - range.from > 20_000) { setSource(null); return }
  setSource(textSource(chapter.id, view.state.doc.toString(), range.from, range.to))
  measureSelection(view)
 }
 const extension=useMemo(()=>{
  const build=(view:EditorView)=>{const body=view.state.doc.toString(),resolved=marks.filter(a=>!a.deletedAt&&a.source.chapterId===chapter.id).flatMap(a=>{const p=locateSource(a.source,body);return 'from'in p?[{...a,from:p.from,to:p.to}]:[]}).sort((a,b)=>a.updatedAt.localeCompare(b.updatedAt)),ranges=[];let offset=0;for(const span of annotatedSegments(body,0,resolved)){const from=offset;offset+=span.text.length;if(!span.ids.length)continue;const a=resolved.find(a=>a.id===span.ids.at(-1))!;ranges.push(Decoration.mark({class:'editor-annotation '+a.style,attributes:{'data-annotation-id':a.id,'data-annotation-ids':span.ids.join(','),style:'--mark-fill:'+annotationColors[a.color].fill}}).range(from,offset))}return Decoration.set(ranges,true)}

  return [ViewPlugin.fromClass(class{decorations:DecorationSet;constructor(view:EditorView){this.decorations=build(view)}update(update:ViewUpdate){if(update.docChanged)this.decorations=build(update.view)}},{decorations:v=>v.decorations}),EditorView.domEventHandlers({mouseover:event=>{const el=(event.target as HTMLElement).closest<HTMLElement>('.editor-annotation');if(el)hover.show(el.dataset.annotationId!,el)},mouseout:event=>{if((event.target as HTMLElement).closest('.editor-annotation'))hover.hide()}})]
 },[chapter.id,marks])
 const create=():Annotation=>annotationForSelection(marks,source!,chapter.body,color,style),selected=marks.find(a=>a.id===hover.hover?.id&&!a.deletedAt)
 return {capture,extension,onScroll:()=>{if(source&&viewRef.current)measureSelection(viewRef.current)},dismiss:()=>setSource(null),tools:<>{lookup!==null&&<WritingLookup w={w} initialQuery={lookup} onClose={()=>setLookup(null)}/>}{source&&anchor&&<SelectionActions source={source} anchor={anchor} onWritingAi={onAi?task=>{const view=viewRef.current;if(view&&!view.state.selection.main.empty){onAi(task,view);setSource(null)}}:undefined} color={color} style={style} onColor={setColor} onStyle={setStyle} busy={w.busy} onLookup={()=>{setLookup(source.quote);setSource(null)}} onHighlight={()=>void w.mutate({kind:'annotation',annotation:create()}).then(v=>{if(v)setSource(null)})} onNote={()=>setEditing(create())} onMaterial={()=>setMaterial(source)} onClose={()=>setSource(null)}/>}<div>{editing&&<AnnotationEditor w={w} value={editing} onClose={()=>{setEditing(null);setSource(null)}}/>}{material&&<KnowledgeEditor w={w} source={material} onClose={()=>{setMaterial(null);setSource(null)}}/>}</div>{selected&&hover.hover&&<AnnotationHover w={w} mark={selected} anchor={hover.hover.anchor} ids={hover.hover.ids} onEnter={hover.stay} onLeave={hover.hide} onEdit={mark=>{setEditing(mark);hover.close()}} onMaterial={s=>{setMaterial(s);hover.close()}}/>}</>}
}
