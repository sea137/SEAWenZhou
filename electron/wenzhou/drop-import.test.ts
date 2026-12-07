import {describe,it,expect} from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {DropImports} from './drop-import'
import {atomicJson} from './storage'
import {validateShortcuts,defaultShortcuts} from '../../src/wenzhou/shortcuts-model'
describe('拖入导入与快捷键',()=>{
 it('来源授权区分小说漫画及EPUB；文件变化与伪造令牌无法继续',()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'wz-drop-'));try{const r=new DropImports(path.join(root,'origins.json'),atomicJson),txt=path.join(root,'小说.txt'),epub=path.join(root,'漫画.epub');fs.writeFileSync(txt,'内容');fs.writeFileSync(epub,'test');const n=r.register(txt,[],[]),e=r.register(epub,[],[]);expect(n.kind).toBe('novel');expect(e.kind).toBe('choose');expect(r.resolve(e.token,'comic')).toBe(epub);expect(()=>r.resolve(n.token,'comic')).toThrow('不匹配');expect(()=>r.resolve('forged','novel')).toThrow('过期');fs.writeFileSync(txt,'新的内容');expect(()=>r.resolve(n.token,'novel')).toThrow('变化')}finally{fs.rmSync(root,{recursive:true,force:true})}})
 it('新导入的小说来源可识别重复，已回收作品不会阻拦重新导入',()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'wz-drop-'));try{const r=new DropImports(path.join(root,'origins.json'),atomicJson),txt=path.join(root,'书.txt');fs.writeFileSync(txt,'书稿');r.remember(txt,'book');expect(r.register(txt,[{id:'book'} as any],[]).duplicateId).toBe('book');expect(r.register(txt,[{id:'book',deletedAt:'now'} as any],[]).duplicateId).toBeUndefined();expect(()=>r.register(root.replace(path.basename(root),'missing'),[],[])).toThrow()}finally{fs.rmSync(root,{recursive:true,force:true})}})
 it('章节改名可自定义且检查全局冲突，旧全局F2不被新默认键覆盖',()=>{expect(validateShortcuts({search:'F2'}).chapterRename).toBe('');expect(validateShortcuts({...defaultShortcuts,chapterRename:'F3'}).chapterRename).toBe('F3');expect(()=>validateShortcuts({...defaultShortcuts,search:'F2'})).toThrow('冲突')})
})
