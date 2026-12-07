import {_electron as electron} from 'playwright'
import {expect} from 'playwright/test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
const root=path.resolve('../comic-ebooks-'+Date.now()),fixtures=path.join(os.homedir(),'Desktop','策划','漫画'),env={...process.env,WENZHOU_LIBRARY_ROOT:path.join(root,'作品')};delete env.ELECTRON_RUN_AS_NODE
const errors=[],results=[];let app
try{
 app=await electron.launch({executablePath:process.env.WENZHOU_TEST_EXE||path.resolve('../electron-runtime/electron.exe'),args:[...(process.env.WENZHOU_TEST_EXE?[]:[path.resolve('build-wenzhou-app')]),'--user-data-dir='+path.join(root,'profile')],env})
 const page=await app.firstWindow();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].setContentSize(1450,1000);BrowserWindow.getAllWindows()[0].showInactive()});await page.waitForSelector('.wz-shelf');await page.getByRole('button',{name:'漫画藏书',exact:true}).click()
 for(const [folder,extension,pages] of [['漂流教室','.epub',193],['寄生獸(全彩版)','.mobi',221]])for(const series of [false,true]){
  const dir=path.join(fixtures,folder),source=series?dir:path.join(dir,fs.readdirSync(dir).filter(n=>n.endsWith(extension)).sort()[0])
  await app.evaluate(({dialog},source)=>{dialog.showOpenDialog=async(_window,options)=>{globalThis.__ebookFilters=options.filters;return{canceled:false,filePaths:[source]}}},source)
  await page.evaluate(()=>{globalThis.__ebookTicks=0;globalThis.__ebookTimer=setInterval(()=>globalThis.__ebookTicks++,50)})
  const t=Date.now();await page.getByRole('button',{name:series?'导入漫画目录':'导入漫画文件',exact:true}).click();const dialog=page.getByRole('dialog',{name:'导入漫画预览',exact:true});await expect(dialog).toBeVisible();const milliseconds=Date.now()-t,ticks=await page.evaluate(()=>{clearInterval(globalThis.__ebookTimer);return globalThis.__ebookTicks});if(milliseconds>500)assert.ok(ticks>milliseconds/200,'后台识别期间界面保持响应')
  if(!series){const filters=await app.evaluate(()=>globalThis.__ebookFilters);assert.ok(filters[0].extensions.includes(extension.slice(1)));assert.ok(filters[0].extensions.includes('mobi'));await expect(dialog.getByLabel('预览漫画页')).toHaveAttribute('max',String(pages))}
  else{await dialog.getByRole('combobox',{name:'导入分册',exact:true}).click();await expect(page.getByRole('option')).toHaveCount(10);await page.getByRole('option').nth(1).click()}
  await expect.poll(()=>dialog.locator('img').first().evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true)
  await dialog.getByRole('button',{name:'导入并阅读',exact:true}).click();await expect.poll(()=>page.locator('.comic-sheet img').first().evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true)
  await expect(page.locator('.wz-titlebar .titlebar-document')).toHaveCount(0);assert.ok(await page.locator('.comic-page-list>button').count()<=50)
  await page.keyboard.press('ArrowRight');await expect(page.locator('input[aria-label=漫画页码]')).toHaveValue('2');await expect.poll(()=>page.locator('.comic-sheet img').first().evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true)
  if(series){await page.locator('input[aria-label=漫画页码]').fill('7');await page.getByRole('combobox',{name:'切换分册',exact:true}).click();await page.getByRole('option').nth(2).click();await page.getByRole('combobox',{name:'切换分册',exact:true}).click();await page.getByRole('option').nth(1).click();await expect(page.locator('input[aria-label=漫画页码]')).toHaveValue('7')}
  await page.getByRole('button',{name:'沉浸',exact:true}).click();await page.keyboard.press('ArrowRight');await expect.poll(()=>page.locator('.comic-sheet img').first().evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);await page.keyboard.press('Escape')
  await page.screenshot({path:path.join(root,folder+(series?'-系列':'-单册')+'.png')});results.push({folder,series,milliseconds,ticks,rendered:true,keyboard:true,volumeResume:series})
  await page.getByRole('button',{name:'漫画书库',exact:true}).click()
 }
 assert.deepEqual(errors,[])
}finally{fs.mkdirSync(root,{recursive:true});fs.writeFileSync(path.join(root,'result.json'),JSON.stringify({root,results,errors},null,2));console.log(JSON.stringify({root,results,errors},null,2));if(app){await app.evaluate(({app})=>app.exit(0)).catch(()=>{});await app.close().catch(()=>{})}}

