import type { Person, Relationship } from './types'
export interface GraphPoint { x: number; y: number }

/** Deterministic breadth-first rings; view positions never overwrite the author's manual layout. */
export function focusedRelations(people: Person[], relations: Relationship[], centerId: string, depth: 1 | 2) {
  const ids = new Set(people.map(p=>p.id)), levels = new Map<string,number>()
  if (!ids.has(centerId)) return { levels, positions: {} as Record<string,GraphPoint> }
  const adjacent = new Map<string,Set<string>>()
  for(const r of relations){if(!ids.has(r.from)||!ids.has(r.to))continue;for(const [a,b] of [[r.from,r.to],[r.to,r.from]]){if(!adjacent.has(a))adjacent.set(a,new Set());adjacent.get(a)!.add(b)}}
  levels.set(centerId,0)
  for(let level=0;level<depth;level++)for(const [id,n] of [...levels])if(n===level)for(const other of adjacent.get(id)??[])if(!levels.has(other))levels.set(other,level+1)
  const positions: Record<string,GraphPoint> = { [centerId]: {x:480,y:310} }
  const direct=people.filter(p=>levels.get(p.id)===1), radius=Math.max(160,direct.length*110/(2*Math.PI))
  direct.forEach((p,i)=>{const angle=-Math.PI/2+2*Math.PI*i/Math.max(1,direct.length);positions[p.id]={x:480+radius*Math.cos(angle),y:310+radius*Math.sin(angle)}})
  const branches=new Map<string,Person[]>()
  for(const person of people.filter(p=>levels.get(p.id)===2)){
    const owner=direct.find(p=>adjacent.get(p.id)?.has(person.id))
    if(owner){if(!branches.has(owner.id))branches.set(owner.id,[]);branches.get(owner.id)!.push(person)}
  }
  for(const [id,children] of branches){
    const parent=positions[id],angle=Math.atan2(parent.y-310,parent.x-480),distance=Math.max(130,children.length*90/1.4)
    children.forEach((person,i)=>{const offset=children.length===1?.5:-.7+i*1.4/(children.length-1);positions[person.id]={x:parent.x+distance*Math.cos(angle+offset),y:parent.y+distance*Math.sin(angle+offset)}})
  }
  return {levels,positions}
}

export function relationshipPath(relation: Relationship, relations: Relationship[], positions: Record<string,GraphPoint>, circle: boolean, centerId: string) {
  const a=positions[relation.from], b=positions[relation.to], dx=b.x-a.x,dy=b.y-a.y,length=Math.max(1,Math.hypot(dx,dy))
  const parallel=relations.filter(r=>(r.from===relation.from&&r.to===relation.to)||(r.to===relation.from&&r.from===relation.to))
  const lane=parallel.findIndex(r=>r.id===relation.id)-(parallel.length-1)/2
  const sign=relation.from<relation.to?1:-1
  const control={x:(a.x+b.x)/2-dy/length*sign*lane*65,y:(a.y+b.y)/2+dx/length*sign*lane*65}
  const clip=(node:GraphPoint,towards:GraphPoint,id:string)=>{const x=towards.x-node.x,y=towards.y-node.y,n=Math.max(1,Math.hypot(x,y));const scale=circle?(id===centerId?61:45)/n:1/Math.max(Math.abs(x)/92,Math.abs(y)/46,1);return {x:node.x+x*scale,y:node.y+y*scale}}
  const start=clip(a,control,relation.from),end=clip(b,control,relation.to)
  return {path:`M${start.x},${start.y} Q${control.x},${control.y} ${end.x},${end.y}`,label:{x:(start.x+end.x+2*control.x)/4,y:(start.y+end.y+2*control.y)/4}}
}
