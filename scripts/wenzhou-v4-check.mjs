import { _electron as electron } from 'playwright'
import { expect } from 'playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
const root=path.resolve('../..'),version=JSON.parse(fs.readFileSync('package.json')).version
const test=path.join(root,'work','v4-check-'+Date.now()),profile=path.join(test,'profile'),screenshots=path.join(root,'outputs','海京文舟-'+version,'实际界面')
fs.mkdirSync(test,{recursive:true});fs.mkdirSync(screenshots,{recursive:true})
const requests=[];let fail=false,slow=false
const server=http.createServer(async(req,res)=>{
  let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):null;requests.push({url:req.url,body,authorization:req.headers.authorization})
  res.setHeader('Content-Type','application/json');if(fail){res.writeHead(429);res.end('{}');return}
  if(req.url==='/v1/models'){res.end(JSON.stringify({data:[{id:'fixture-writing-model'}]}));return}
  if(req.url==='/v1/chat/completions'){if(slow){const timer=setTimeout(()=>{if(!res.destroyed)res.end(JSON.stringify({choices:[{message:{content:'过时建议'},finish_reason:'stop'}]}))},5000);res.on('close',()=>clearTimeout(timer));return}res.end(JSON.stringify({model:'fixture-writing-model',choices:[{message:{content:'牛皮纸信封的一角，洇着未干的雨水。'},finish_reason:'stop'}]}));return}
  res.writeHead(404);res.end('{}')
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port
const env={...process.env,WENZHOU_LIBRARY_ROOT:path.join(test,'资料','作品')};delete env.ELECTRON_RUN_AS_NODE
const executable=process.env.WENZHOU_TEST_EXE||path.join(root,'work','electron-runtime','electron.exe')
const result={version,test,steps:[],errors:[]};let app,page,bookId
const pass=name=>{result.steps.push(name);console.log('PASS '+name)}
const launch=async()=>{
  app=await electron.launch({executablePath:executable,args:[...(process.env.WENZHOU_TEST_EXE?[]:[path.resolve('build-wenzhou-app')]),'--user-data-dir='+profile],env})
  page=await app.firstWindow();page.on('pageerror',e=>result.errors.push(e.message));await expect(page.getByRole('heading',{name:'我的书架',exact:true})).toBeVisible()
  await app.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:1})})
}
const palette=async(query)=>{await page.keyboard.press('Control+k');await page.getByLabel('搜索章节、正文、人物或功能').fill(query);await expect(page.locator('.palette-results>button').first()).toContainText(query);await page.keyboard.press('Enter')}
const select=async(text)=>{await page.locator('.cm-content').evaluate((el,text)=>{const view=el.cmTile.root.view;const from=view.state.doc.toString().indexOf(text);if(from<0)throw Error('Missing selection fixture');view.dispatch({selection:{anchor:from,head:from+text.length}});view.focus()},text)}
const openBook=async()=>{await palette('返回书架');await page.getByRole('button',{name:'打开作品 体验与 AI 验收',exact:true}).click();await expect(page.locator('.cm-content')).toBeVisible()}
const prefs=()=>page.evaluate(async()=>(await window.wenzhou.boot()).preferences)
try{
  await launch();await page.getByRole('button',{name:'新建作品',exact:true}).first().click();await page.getByLabel('作品名称',{exact:true}).fill('体验与 AI 验收');await page.getByRole('button',{name:'创建并开始写作'}).click();await expect(page.locator('.cm-content')).toBeVisible()
  bookId=await page.evaluate(async()=>(await window.wenzhou.boot()).library[0].id)
  const original='雾气遮住了钟楼。\n\n牛皮纸信封被雨水浸湿了一角。\n\n林舟沉默着，钟楼的指针没有动。'
  await page.locator('.cm-content').fill(original);await page.getByRole('button',{name:'保存',exact:true}).click()
  await page.evaluate(id=>window.wenzhou.mutateBook(id,{kind:'edit-book',patch:{world:'保密世界资料不应自动发给模型。'}}),bookId)
  await openBook()
  await page.keyboard.press('Control+=');await expect.poll(async()=>(await prefs()).uiZoom).toBe(1.1)
  expect(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.getZoomFactor())).toBeCloseTo(1.1)
  await page.keyboard.press('Control+-');await expect.poll(async()=>(await prefs()).uiZoom).toBe(1)
  await page.keyboard.press('Control+=');await page.keyboard.press('Control+0');await expect.poll(async()=>(await prefs()).uiZoom).toBe(1)
  pass('正文聚焦时 Ctrl +/-/0 控制整个界面，持久化且不改正文排版')
  await palette('外观与字体');await page.getByRole('button',{name:'墨夜',exact:true}).click();await expect(page.locator('.wz-app')).toHaveAttribute('data-theme','night')
  expect(await page.locator('.wz-titlebar').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(29, 43, 51)')
  await page.screenshot({path:path.join(screenshots,'07-主题标题栏与设置.png')})
  await page.getByLabel('界面字体',{exact:true}).selectOption('Consolas');expect(await page.locator('.settings-nav').evaluate(el=>getComputedStyle(el).fontFamily)).toContain('Consolas');expect((await prefs()).fontFamily).toBe('宋体')
  await page.getByRole('slider',{name:'字号',exact:true}).focus();await page.keyboard.press('End');await expect.poll(async()=>(await prefs()).fontSize).toBe(96)
  await page.getByRole('button',{name:'恢复默认字号',exact:true}).click();await expect.poll(async()=>(await prefs()).fontSize).toBe(20)
  await page.getByRole('slider',{name:'行距',exact:true}).focus();await page.keyboard.press('End');await page.getByRole('button',{name:'恢复默认排版',exact:true}).click();await expect.poll(async()=>(await prefs()).lineHeight).toBe(1.9)
  await page.getByRole('button',{name:'极简白',exact:true}).click();expect(await page.locator('.wz-titlebar').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(247, 247, 248)')
  await page.getByRole('button',{name:'石墨黑',exact:true}).click();await page.getByLabel('界面缩放比例').selectOption('1.5')
  await expect.poll(async()=>(await prefs()).uiZoom).toBe(1.5);await page.keyboard.press('Control+0')
  pass('标题栏随明暗主题变化，界面字体独立，单项与整组排版可重置')
  await openBook();await page.keyboard.press('Control+Shift+f');await page.getByLabel('搜索章节、正文、人物或功能').fill('钟楼');await expect(page.getByRole('option')).toHaveCount(2)
  await page.screenshot({path:path.join(screenshots,'08-搜索与跳转.png')});await page.keyboard.press('Enter')
  expect(await page.locator('.cm-content').evaluate(el=>{const view=el.cmTile.root.view,s=view.state.selection.main;return view.state.sliceDoc(s.from,s.to)})).toBe('钟楼')
  await page.keyboard.press('Control+k');await page.getByLabel('搜索章节、正文、人物或功能').fill('保密世界');await page.getByRole('option').click();await expect(page.getByRole('heading',{name:'地点与世界设定',exact:true})).toBeVisible()
  pass('Ctrl K / Ctrl Shift F 搜索正文定位选文、世界设定和功能跳转')
  await palette('AI 模型与连接')
  await page.getByLabel('服务商',{exact:true}).selectOption('custom');await page.getByLabel('显示名称',{exact:true}).fill('验收用兼容 API')
  await page.getByLabel('API 地址',{exact:true}).fill('http://127.0.0.1:'+port+'/v1');await page.getByLabel('API Key',{exact:true}).fill('fixture-key-not-personal')
  await page.locator('.ai-model-row input').fill('fixture-writing-model');await page.getByRole('button',{name:'保存连接',exact:true}).click();await expect(page.locator('.ai-settings-message')).toContainText('连接已保存')
  await page.getByRole('button',{name:'测试连接 / 获取模型',exact:true}).click();await expect(page.locator('.ai-settings-message')).toContainText('连接成功')
  expect(requests.filter(r=>r.body)).toHaveLength(0);expect(fs.readFileSync(path.join(profile,'ai-connections.json'),'utf8')).not.toContain('fixture-key-not-personal')
  await page.screenshot({path:path.join(screenshots,'09-API模型配置.png')})
  pass('真实主进程加密保存密钥、获取兼容 API 模型列表，配置阶段不发送小说')
  await palette('正文');const chosen='牛皮纸信封被雨水浸湿了一角。';await select(chosen)
  await page.getByRole('button',{name:'写作助手',exact:true}).click();await expect(page.locator('.ai-selected-text')).toContainText(chosen)
  await page.getByRole('button',{name:'生成润色建议',exact:true}).click();await expect(page.getByLabel('可编辑建议稿')).toHaveValue('牛皮纸信封的一角，洇着未干的雨水。')
  const sent=requests.find(r=>r.body)?.body;expect(sent.messages[1].content).toContain(chosen);expect(sent.messages[1].content).not.toContain('保密世界资料');expect(sent.messages[1].content).not.toContain('雾气遮住')
  expect((await page.evaluate(id=>window.wenzhou.openBook(id),bookId)).chapters[0].body).toBe(original)
  await page.screenshot({path:path.join(screenshots,'10-AI建议对比.png')})
  await page.getByRole('button',{name:'采纳并替换选文',exact:true}).click();await expect(page.locator('.cm-content')).toContainText('洇着未干的雨水')
  await page.locator('.cm-content').focus();await page.keyboard.press('Control+z');expect(await page.locator('.cm-content').evaluate(el=>el.cmTile.root.view.state.doc.toString())).toBe(original)
  await page.getByRole('button',{name:'保存',exact:true}).click();const histories=await page.evaluate(async id=>{const p=await window.wenzhou.openBook(id);return window.wenzhou.history(id,p.chapters[0].id)},bookId);expect(histories.some(h=>h.body===original)).toBe(true)
  pass('真实 HTTP 生成只发送选文、对比前正文不变、采纳留快照且可撤销')
  await select(chosen);await page.getByRole('button',{name:'生成润色建议',exact:true}).click();await expect(page.getByLabel('可编辑建议稿')).toBeVisible()
  await page.locator('.cm-content').focus();await page.keyboard.press('Control+End');await page.keyboard.insertText('正文已变。')
  await expect(page.getByRole('button',{name:'采纳并替换选文',exact:true})).toBeDisabled();await expect(page.locator('.ai-stale')).toBeVisible();await page.getByRole('button',{name:'暂不采纳',exact:true}).click()
  fail=true;await select(chosen);await page.getByRole('button',{name:'生成润色建议',exact:true}).click();await expect(page.locator('.ai-panel-message')).toContainText('额度不足');fail=false
  slow=true;await page.getByRole('button',{name:'生成润色建议',exact:true}).click();await expect(page.getByRole('button',{name:'停止生成',exact:true})).toBeVisible();await page.getByRole('button',{name:'停止生成',exact:true}).click();await expect(page.locator('.ai-panel-message')).toContainText('已取消');slow=false
  pass('正文变更后禁止覆盖，服务错误可读，停止生成会中断请求')
  await palette('外观与字体');await page.getByRole('button',{name:'恢复软件默认设置',exact:true}).click();await expect.poll(async()=>(await prefs()).theme).toBe('paper')
  expect((await page.evaluate(()=>window.wenzhou.aiConnections())).length).toBe(1)
  await page.getByLabel('界面缩放比例').selectOption('1.1');await app.close();await launch();await expect.poll(async()=>(await prefs()).uiZoom).toBe(1.1)
  expect(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.getZoomFactor())).toBeCloseTo(1.1)
  expect((await page.evaluate(()=>window.wenzhou.aiConnections()))[0].hasKey).toBe(true);await page.keyboard.press('Control+0')
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].maximize());await expect.poll(()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isMaximized())).toBe(true);await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].unmaximize());await expect.poll(()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isMaximized())).toBe(false);await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(900,720));await expect.poll(()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getBounds().width)).toBeLessThan(905)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.getByRole('button',{name:'打开作品 体验与 AI 验收',exact:true}).click();for(let i=0;i<8;i++)await page.keyboard.press('Control+=');await expect.poll(async()=>(await prefs()).uiZoom).toBe(1.75);result.compact={renderer:await page.evaluate(()=>({innerWidth,outerWidth,matches:matchMedia('(max-width:760px)').matches})),native:await app.evaluate(({BrowserWindow})=>({bounds:BrowserWindow.getAllWindows()[0].getBounds(),zoom:BrowserWindow.getAllWindows()[0].webContents.getZoomFactor()}))};console.log(result.compact);await expect(page.locator('.side-left')).toHaveClass(/is-compact/);await page.getByRole('button',{name:'写作助手',exact:true}).click();await expect(page.locator('.side-right')).toHaveClass(/compact-expanded/);await page.keyboard.press('Control+0');pass('恢复默认保留作品和 AI 连接，重启保留缩放；900px 窗口放大到 175% 时侧栏改为浮层')
  expect(result.errors).toEqual([]);result.status='PASS'
}catch(error){result.status='FAIL';result.error=String(error);if(page)await page.screenshot({path:path.join(test,'failure.png')});throw error}
finally{fs.writeFileSync(path.join(root,'work','v4-check-latest.json'),JSON.stringify({...result,httpRequests:requests.length},null,2));await app?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
