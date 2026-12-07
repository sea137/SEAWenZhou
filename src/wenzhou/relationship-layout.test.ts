import { describe, it, expect } from 'vitest'
import { focusedRelations, relationshipPath } from './relationship-layout'
import type { Person, Relationship } from './types'
const people = ['a','b','c','d','e'].map(id=>({id,name:id,graphPosition:{x:12,y:15}} as Person))
const edges: Relationship[] = [{id:'ab',from:'a',to:'b',label:'友谊',kind:'ally'},{id:'bc',from:'b',to:'c',label:'敌人',kind:'conflict'},{id:'cd',from:'c',to:'d',label:'家人',kind:'family'},{id:'ca',from:'c',to:'a',label:'单方面信任',kind:'ally',direction:'forward'}]
describe('人物中心视图',()=>{
  it('按最短关系距离展开，循环不重复，不连通人物不混入',()=>{
    const one=focusedRelations(people,edges,'a',1),two=focusedRelations(people,edges,'a',2)
    expect([...one.levels]).toEqual([['a',0],['b',1],['c',1]])
    expect(two.levels.get('d')).toBe(2);expect(two.levels.has('e')).toBe(false)
    expect(new Set(Object.keys(two.positions)).size).toBe(4)
    expect(people[0].graphPosition).toEqual({x:12,y:15})
  })
  it('类型筛选后重新计算范围，孤立中心仍可见',()=>{
    const value=focusedRelations(people,edges.filter(r=>r.kind==='family'),'a',2)
    expect([...value.levels]).toEqual([['a',0]])
    expect(value.positions.a).toEqual({x:480,y:310})
  })
  it('同一对人物的反向关系使用不同曲线，箭头端点离开节点内部',()=>{
    const a={id:'1',from:'a',to:'b',label:'甲',kind:'ally'} as Relationship,b={...a,id:'2',from:'b',to:'a'}
    const positions={a:{x:0,y:0},b:{x:300,y:0}}
    const first=relationshipPath(a,[a,b],positions,true,'a'),second=relationshipPath(b,[a,b],positions,true,'a')
    expect(first.label.y).not.toBe(second.label.y)
    expect(first.path).not.toContain('M0,0 ')
    expect(second.path).not.toContain('M300,0 ')
  })
})
