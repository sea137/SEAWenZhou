/** LRU budget counts estimated decoded bytes, rather than only file count. */
export class MemoryCache<T>{
 private items=new Map<string,{value:T;bytes:number}>();bytes=0
 constructor(readonly budget:number,private dispose:(value:T)=>void=()=>{}){}
 get(key:string){const item=this.items.get(key);if(!item)return;this.items.delete(key);this.items.set(key,item);return item.value}
 set(key:string,value:T,bytes:number){if(bytes<0||!Number.isFinite(bytes)||bytes>this.budget)throw Error('缓存项目超过预算。');this.delete(key);this.items.set(key,{value,bytes});this.bytes+=bytes;while(this.bytes>this.budget)this.delete(this.items.keys().next().value!)}
 delete(key:string){const item=this.items.get(key);if(item){this.bytes-=item.bytes;this.items.delete(key);this.dispose(item.value)}}
 clear(){for(const key of this.items.keys())this.delete(key)}
 get size(){return this.items.size}
}
