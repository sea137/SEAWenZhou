import{useEffect,useRef,useState}from'react'
import{Button}from'./ui'
import{comicPageUrl}from'./comic-model'
import{comicThumbnail,comicRaster,renderComicPdf}from'./comic-resources'
export function ComicImage({book,pageId,thumb=false,onSize}:{book:{id:string};pageId:string;thumb?:boolean;onSize?:(width:number,height:number)=>void}){
 const[failed,setFailed]=useState(false),[retry,setRetry]=useState(0),[src,setSrc]=useState(''),canvas=useRef<HTMLCanvasElement>(null),pdf=Number(pageId.match(/-pdf-(\d+)$/)?.[1]||0),url=comicPageUrl(book.id,pageId)+(retry?'?retry='+retry:'');const sizeRef=useRef(onSize);sizeRef.current=onSize
 useEffect(()=>{let alive=true;const controller=new AbortController();setFailed(false);setSrc('');if(pdf&&canvas.current){void renderComicPdf(url,pdf,canvas.current,thumb,controller.signal).then(size=>{if(alive){canvas.current!.dataset.ready='true';sizeRef.current?.(size.width,size.height)}}).catch(()=>{if(alive)setFailed(true)})}else if(thumb){void comicThumbnail(url,controller.signal).then(src=>{if(alive)setSrc(src)}).catch(()=>{if(alive)setFailed(true)})}else{void comicRaster(url,controller.signal).then(value=>{if(alive){sizeRef.current?.(value.width,value.height);setSrc(value.src)}}).catch(()=>{if(alive)setFailed(true)})}return()=>{alive=false;controller.abort()}},[url,thumb,pdf])
 return failed?<div className="comic-image-error" role="status">图片无法读取<Button onClick={()=>{setFailed(false);setRetry(v=>v+1)}}>重试此页</Button></div>:pdf?<canvas ref={canvas} aria-label={thumb?'PDF漫画缩略图':'PDF漫画页面'}/>:!src?<div className="comic-image-loading" aria-label="正在加载漫画图片"/>:<img key={retry} src={src} alt={thumb?'漫画缩略图':'漫画页面'} draggable={false} onError={()=>setFailed(true)}/>
}
