import { useEffect, useMemo, useState } from 'react'
import {SelectControl} from './select-control'
import { Search, Type, Check, RefreshCw } from 'lucide-react'
import type { FontInfo } from './types'
import type { Workspace } from './workspace'
import { desktop, explain } from './workspace'
import { Button, Field, Modal } from './ui'

export function FontSettings({ w, field = 'fontFamily' }: { w: Workspace; field?: 'fontFamily' | 'uiFontFamily' }) {
 return <FontPicker value={w.boot!.preferences[field]} onChange={family=>w.updatePreferences({[field]:family})} label={field==='uiFontFamily'?'界面字体':'正文字体'}/>
}
export function FontPicker({value,onChange,label='阅读字体'}:{value:string;onChange:(family:string)=>void;label?:string}) {
 const [fonts, setFonts] = useState<FontInfo[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [open, setOpen] = useState(false), [query, setQuery] = useState('')
  const load = () => { setLoading(true); setError(''); void desktop.fonts().then(setFonts).catch(e => setError(explain(e))).finally(() => setLoading(false)) }
  useEffect(load, [])
  const options = useMemo(() => {
    const current = { family: value, label: value }
    const fallback = ['宋体','Microsoft YaHei','等线','楷体','Consolas'].map(family => ({ family, label: family }))
    const list = fonts.length ? fonts : fallback
    return list.some(f => f.family === current.family) ? list : [current, ...list]
  }, [fonts, value])
  const visible = options.filter(f => (f.label + f.family).toLowerCase().includes(query.toLowerCase()))
  return <><Field label={label}><SelectControl label={label} value={value} onChange={onChange} options={options.map(f=>({value:f.family,label:f.label}))}/></Field><div className="font-browser-launch"><span className="muted">{loading ? '正在读取本机字体…' : fonts.length ? `本机已安装 ${fonts.length} 个字体家族` : error || '使用常用字体列表'}<br />{'中文缺字会由系统回退。'}</span><Button onClick={() => setOpen(true)}><Type size={15} />{'浏览与预览字体'}</Button></div>
    {open && <Modal wide title={'选择'+label} onClose={() => setOpen(false)}><div className="font-browser-toolbar"><label className="search"><Search size={16} /><input autoFocus aria-label="搜索字体" placeholder="搜索中文名或英文名…" value={query} onChange={e => setQuery(e.target.value)} /></label><span className="muted">{visible.length} 个选项</span><Button onClick={load} disabled={loading}><RefreshCw size={14} />重新读取</Button></div><p className="muted">列表来自本机已安装字体，不会额外下载或捆绑字体文件。点击卡片立即应用。</p><div className="font-browser-list">{visible.map(f => <button key={f.family} className={`font-card ${value === f.family ? 'selected' : ''}`} onClick={() => onChange(f.family)}><strong>{f.label}{value === f.family && <Check size={15} />}</strong><span style={{ fontFamily: `"${f.family}",SimSun,serif` }}>雾港来信，故事仍在继续。</span><small style={{ fontFamily: `"${f.family}",serif` }}>The story begins · 0123456789</small></button>)}</div><footer className="modal-actions"><Button primary onClick={() => setOpen(false)}>完成</Button></footer></Modal>}
  </>
}
