import{it,expect,vi}from'vitest'
import fs from'node:fs'
import path from'node:path'
import os from'node:os'
import{PDFDocument}from'pdf-lib'
import{ComicStore}from'./comics'
import*as metadata from'./comic-pdf-metadata'
it('重复识别跨实例复用页数缓存，文件变更后重新解析，缓存损坏仍可导入',async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'wz-pdf-cache-')),source=path.join(root,'本册.pdf'),profile=path.join(root,'profile'),spy=vi.spyOn(metadata,'comicPdfSizes');const write=async(n:number)=>{const d=await PDFDocument.create();for(let i=0;i<n;i++)d.addPage([600,800]);fs.writeFileSync(source,await d.save())};try{await write(2);const make=()=>new ComicStore(profile,path.join(root,'managed'));const a=await make().preview(source);expect(a.pages).toHaveLength(2);const b=await make().preview(source);expect(b.pages).toEqual(a.pages);expect(spy).toHaveBeenCalledTimes(1);await write(3);expect((await make().preview(source)).pages).toHaveLength(3);expect(spy).toHaveBeenCalledTimes(2);fs.writeFileSync(path.join(profile,'comic-pdf-index.json'),'bad cache');expect((await make().preview(source)).pages).toHaveLength(3);expect(spy).toHaveBeenCalledTimes(3)}finally{spy.mockRestore();fs.rmSync(root,{recursive:true,force:true})}})
