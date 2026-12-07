import { describe, it, expect, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { WritingAi, apiBase } from './ai'
const roots: string[] = []
const parent = path.resolve('../wenzhou-test-data')
const setup = (transport: (input: string, init?: RequestInit) => Promise<Response>) => {
  fs.mkdirSync(parent,{recursive:true}); const root=fs.mkdtempSync(path.join(parent,'ai-'));roots.push(root)
  const secret=crypto.randomBytes(32),cipher={isEncryptionAvailable:()=>true,encryptString:(text:string)=>{const iv=crypto.randomBytes(16),c=crypto.createCipheriv('aes-256-cbc',secret,iv);return Buffer.concat([iv,c.update(text),c.final()])},decryptString:(value:Buffer)=>{const c=crypto.createDecipheriv('aes-256-cbc',secret,value.subarray(0,16));return Buffer.concat([c.update(value.subarray(16)),c.final()]).toString()}}
  const ai=new WritingAi(root,cipher,transport),id=crypto.randomUUID()
  ai.save({id,name:'验收模型',provider:'custom',baseUrl:'http://127.0.0.1:8888/v1',model:'test-model',apiKey:'test-only-secret',maxTokens:4096})
  return {ai,id,root}
}
afterEach(()=>{for(const root of roots.splice(0)){if(path.dirname(root)!==parent||!path.basename(root).startsWith('ai-'))throw Error('Unsafe cleanup');fs.rmSync(root,{recursive:true,force:true})}})
describe('API 写作辅助',()=>{
  it('资料识别沿用加密连接和显式请求，使用提取JSON系统提示而非正文续写',async()=>{
    let sent:any,requests=0
    const {ai,id}=setup(async(_url,init)=>{requests++;sent=JSON.parse(init!.body as string);return Response.json({choices:[{message:{content:'{"candidates":[]}'},finish_reason:'stop'}]})})
    expect(requests).toBe(0)
    const result=await ai.generate({requestId:crypto.randomUUID(),connectionId:id,task:'资料识别',instruction:'返回严格JSON',text:'本章的待分析文字',context:'当前章名称'})
    expect(requests).toBe(1);expect(sent.messages[0].content).toContain('完整JSON');expect(sent.messages[0].content).toContain('不续写');expect(sent.messages[1].content).toContain('本章的待分析文字');expect(result.text).toBe('{"candidates":[]}')
  })
  it('规范 API 路径，远程明文与地址内密钥被拒绝',()=>{
    expect(apiBase('https://api.openai.com')).toBe('https://api.openai.com/v1')
    expect(apiBase('https://api.deepseek.com/')).toBe('https://api.deepseek.com')
    expect(apiBase('http://localhost:11434/v1/chat/completions')).toBe('http://localhost:11434/v1')
    expect(()=>apiBase('http://example.com/v1')).toThrow('HTTPS')
    expect(()=>apiBase('https://user:key@example.com/v1')).toThrow('密钥')
  })
  it('配置不返回密钥，磁盘不存明文，更换端点须重新输入，删除后列表移除',()=>{
    const {ai,id,root}=setup(async()=>new Response('{}'))
    expect(JSON.stringify(ai.list())).not.toContain('test-only-secret')
    expect(fs.readFileSync(path.join(root,'ai-connections.json'),'utf8')).not.toContain('test-only-secret')
    expect(()=>ai.save({...ai.list()[0],baseUrl:'https://other.example/v1'})).toThrow('重新填写')
    ai.delete(id);expect(ai.list()).toEqual([])
  })
  it('仅显式请求后发送选文与上下文，正文从不直接保存',async()=>{
    let sent:any,requests=0
    const {ai,id}=setup(async(url,init)=>{requests++;expect(url).toBe('http://127.0.0.1:8888/v1/chat/completions');sent=JSON.parse(init!.body as string);return Response.json({choices:[{message:{content:'润色后的正文'},finish_reason:'stop'}],model:'test-model'})})
    expect(requests).toBe(0)
    const value=await ai.generate({requestId:crypto.randomUUID(),connectionId:id,task:'润色',instruction:'简练',text:'选中段落',context:'只勾选此资料'})
    expect(requests).toBe(1);expect(sent.messages[1].content).toContain('选中段落');expect(sent.messages[1].content).toContain('只勾选此资料');expect(sent.max_tokens).toBe(4096);expect(value.text).toBe('润色后的正文')
  })
  it('模型列表与截断标志正确解析，空选文和过量内容被拦截',async()=>{
    const {ai,id}=setup(async(url)=>url.endsWith('/models')?Response.json({data:[{id:'b'},{id:'a'},{id:12}]}):Response.json({choices:[{message:{content:'尚未完整'},finish_reason:'length'}]}))
    expect(await ai.models(id)).toEqual(['a','b'])
    const req={requestId:crypto.randomUUID(),connectionId:id,task:'扩写',instruction:'',text:'段落',context:''}
    expect((await ai.generate(req)).truncated).toBe(true)
    await expect(ai.generate({...req,text:''})).rejects.toThrow('先选中')
    await expect(ai.generate({...req,context:'文'.repeat(40001)})).rejects.toThrow('过长')
  })
  it('服务失败返回可读错误，不回显可能含密钥的服务端响应',async()=>{
    const {ai,id}=setup(async()=>new Response('sensitive-service-body-test-only-secret',{status:401}))
    await expect(ai.models(id)).rejects.toThrow('API Key 无效')
  })
  it('停止会中止进行中的请求，允许再次生成',async()=>{
    const {ai,id}=setup(async(_url,init)=>new Promise((_resolve,reject)=>{init!.signal!.addEventListener('abort',()=>reject(new Error('abort')))}))
    const promise=ai.generate({requestId:'cancel-me',connectionId:id,task:'润色',instruction:'',text:'选文',context:''})
    ai.cancel('cancel-me');await expect(promise).rejects.toThrow('已取消')
  })
})
