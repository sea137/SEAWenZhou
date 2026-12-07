import fs from'node:fs'
import{atomicJson}from'./storage'
type Size={width:number;height:number}
/** Optional metadata only. File fingerprints invalidate stale results; corrupt caches are ignored. */
export class ComicPdfIndex{
 private items=new Map<string,Size[]>();private loaded=false;private dirty=false
 constructor(private file:string){}
 private load(){if(this.loaded)return;this.loaded=true;try{const data=JSON.parse(fs.readFileSync(this.file,'utf8'));if(data.version!==1||!Array.isArray(data.entries))return;for(const[key,sizes]of data.entries){if(typeof key==='string'&&/^[a-f0-9]{24}$/.test(key)&&this.valid(sizes))this.items.set(key,sizes)}this.trim()}catch{}}
 private valid(sizes:unknown):sizes is Size[]{return Array.isArray(sizes)&&sizes.length>0&&sizes.length<=10000&&sizes.every(p=>p&&Number.isFinite(p.width)&&p.width>0&&Number.isFinite(p.height)&&p.height>0)}
 private trim(){let count=[...this.items.values()].reduce((n,v)=>n+v.length,0);while(this.items.size>256||count>50000){const key=this.items.keys().next().value!;count-=this.items.get(key)!.length;this.items.delete(key)}}
 get(key:string){this.load();const found=this.items.get(key);if(found){this.items.delete(key);this.items.set(key,found)}return found}
 set(key:string,sizes:Size[]){this.load();if(!this.valid(sizes))return;this.items.set(key,sizes);this.trim();this.dirty=true}
 flush(){if(!this.dirty)return;try{atomicJson(this.file,{version:1,entries:[...this.items]});this.dirty=false}catch{/* A cache write must not prevent importing the original comic. */}}
}
