import { useState, useRef } from 'react'
import {coverPalette,coverInk,coverTransform,coverPanBounds,clampCoverTransform,defaultCoverTransform} from './cover-model'
import {SelectControl} from './select-control'
import { ImagePlus, RotateCcw, Check } from 'lucide-react'
import type { Book, BookCover } from './types'
import { desktop, explain, type Workspace } from './workspace'
import { Button, Cover, Field, Modal } from './ui'

const blank: BookCover = { tone: 0, image: '', fit: 'contain' }

export function CoverEditor({ w, book, onDone }: { w: Workspace; book: Book; onDone: () => void }) {
  const [cover, setCover] = useState<BookCover>(book.cover || blank)
  const [title, setTitle] = useState(book.title), [author, setAuthor] = useState(book.author)
  const [aspect,setAspect]=useState(2/3),[hex,setHex]=useState(book.cover?.customColor||'')
  const drag=useRef<{pointer:number;x:number;y:number;width:number;height:number;startX:number;startY:number}|null>(null)
  const transform=coverTransform(cover),bounds=coverPanBounds(aspect,cover.fit,transform.zoom),validHex=/^#[a-f0-9]{6}$/i.test(hex)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const dirty = () => { w.formDirty.current = true }
  const adjust=(patch:Partial<NonNullable<BookCover['transform']>>)=>{setCover(old=>({...old,transform:clampCoverTransform(old,aspect,patch)}));dirty()}
  const close = async () => { if (!busy && (!w.formDirty.current || await desktop.confirm('放弃尚未保存的封面修改？'))) onDone() }
  const importImage = async () => {
    setBusy(true); setError('')
    try { const image = await desktop.importCover(); if (image) { setCover(old => ({ ...old, image,fit:'cover',transform:{...defaultCoverTransform} })); dirty() } } catch (error) { setError(explain(error)) } finally { setBusy(false) }
  }
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const project = await desktop.mutateBook(book.id, { kind: 'edit-cover', cover, title, author })
      if (w.project?.book.id === book.id) w.applyProject(project)
      await w.refreshLibrary(); onDone(); w.notice('封面已保存，书架与作品目录已同步更新。')
    } catch (error) { setError(explain(error)) } finally { setBusy(false) }
  }
  return <Modal title="编辑作品封面" onClose={() => void close()} wide><form onSubmit={event => void save(event)} onChange={dirty}>
    <p className="dialog-lede">用简洁的文字封面，或换上你自己的图片。</p>
    <fieldset disabled={busy} className="cover-edit-layout"><section className="cover-live-preview"><div className={'cover-crop-preview '+(cover.image?'has-image':'')} role="group" aria-label="封面取景预览" tabIndex={cover.image?0:undefined} onLoadCapture={e=>{if(e.target instanceof HTMLImageElement)setAspect(e.target.naturalWidth/e.target.naturalHeight||2/3)}} onPointerDown={e=>{if(!cover.image||busy)return;e.preventDefault();const box=e.currentTarget.getBoundingClientRect();drag.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,width:box.width,height:box.height,startX:transform.x,startY:transform.y};e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{const d=drag.current;if(!d||d.pointer!==e.pointerId)return;adjust({x:d.startX+(e.clientX-d.x)/d.width*100,y:d.startY+(e.clientY-d.y)/d.height*100})}} onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}} onKeyDown={e=>{const key=e.key,step=e.shiftKey?5:1;if(!key.startsWith('Arrow')||!cover.image)return;e.preventDefault();adjust(key==='ArrowLeft'?{x:transform.x-step}:key==='ArrowRight'?{x:transform.x+step}:key==='ArrowUp'?{y:transform.y-step}:{y:transform.y+step})}}><Cover title={title || '作品名称'} author={author} cover={cover} form={book.shelf?.form}/>{cover.image&&cover.fit==='cover'&&<span className="cover-crop-grid" aria-hidden="true"/>}</div><span>{cover.image?'拖动图片取景 · 方向键微调':'书架预览 · 2 : 3'}</span></section>
      <div className="form-stack"><Field label="作品名称"><input autoFocus required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} /></Field><Field label="作者 / 笔名"><input maxLength={160} value={author} onChange={e => setAuthor(e.target.value)} /></Field>
        <Field label="封面配色"><div className="cover-tone-options">{coverPalette.map(({name,color},tone)=><button type="button" key={name} aria-label={'封面配色 '+name} aria-pressed={!cover.customColor&&cover.tone===tone} style={{background:color,color:coverInk(color)}} onClick={()=>{setCover(old=>({...old,tone,customColor:undefined}));setHex('');dirty()}}>{!cover.customColor&&cover.tone===tone&&<Check size={14}/>}<span>{name}</span></button>)}</div></Field>
        <div className="cover-custom-color"><input aria-label="自定义封面颜色" value={hex} placeholder="#RRGGBB 自定义颜色" maxLength={7} spellCheck={false} onChange={e=>setHex(e.target.value)}/><Button type="button" disabled={!validHex} onClick={()=>{setCover(old=>({...old,customColor:hex.toLowerCase()}));dirty()}}>应用颜色</Button></div>
        <div className="cover-import-actions"><Button type="button" onClick={() => void importImage()}><ImagePlus size={17} />{cover.image ? '更换封面图片' : '选择本地图片'}</Button><Button type="button" onClick={() => { setCover(old=>({...old,image:'',fit:'contain',transform:undefined})); dirty() }}><RotateCcw size={15} />恢复文字封面</Button></div>
        {cover.image&&<section className="cover-image-tools"><Field label="图片显示方式"><SelectControl label="图片显示方式" value={cover.fit} onChange={fit=>{setCover(old=>({...old,fit:fit as BookCover['fit'],transform:{...defaultCoverTransform}}));dirty()}} options={[{value:'contain',label:'完整显示 · 保留整张图片'},{value:'cover',label:'裁剪铺满 · 拖动选择取景'},{value:'fill',label:'拉伸铺满 · 改变图片比例'}]}/></Field><Field label="图片缩放"><div className="cover-adjust-slider"><input type="range" aria-label="图片缩放" min="1" max="4" step="0.01" value={transform.zoom} onChange={e=>adjust({zoom:Number(e.target.value)})}/><output>{Math.round(transform.zoom*100)}%</output></div></Field>{(['x','y'] as const).map(axis=><Field key={axis} label={axis==='x'?'水平取景':'垂直取景'}><div className="cover-adjust-slider"><input type="range" aria-label={axis==='x'?'水平取景':'垂直取景'} min={-bounds[axis]} max={bounds[axis]} step="0.1" value={transform[axis]} disabled={bounds[axis]<.1} onChange={e=>adjust({[axis]:Number(e.target.value)})}/><output>{Math.round(transform[axis])}%</output></div></Field>)}<Button type="button" onClick={()=>adjust({...defaultCoverTransform})}><RotateCcw size={14}/>重置取景</Button><p className="muted">取景框内就是最终封面。裁剪模式会限制拖动范围，避免露出空白；配色也用于完整显示时的衬底。</p></section>}
        <p className="muted">支持 JPG、PNG、WebP，建议 2:3 竖图。图片随作品保存在本机，并随作品备份；原图片不会被改动。图片已有文字时，不再叠加书名。</p>
      </div></fieldset>{error && <p className="form-error" role="alert">{error}</p>}<footer className="modal-actions"><Button type="button" disabled={busy} onClick={() => void close()}>取消</Button><Button primary type="submit" disabled={busy}>{busy ? '正在处理…' : '保存封面'}</Button></footer>
  </form></Modal>
}
