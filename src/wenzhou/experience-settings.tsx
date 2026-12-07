import {shortcutLabel} from './shortcuts-model'
import { RotateCcw, Minus, Plus } from 'lucide-react'
import { defaultPreferences } from './types'
import type { Preferences } from './types'
import { FontSettings } from './fonts'
import { Button, Field } from './ui'
import { desktop, type Workspace } from './workspace'

export const proseDefaults = Object.fromEntries(['fontFamily','fontSize','lineHeight','contentWidth','paragraphGap','indent'].map(key => [key, defaultPreferences[key as keyof Preferences]])) as Partial<Preferences>
export function ResetSettings({ w }: { w: Workspace }) {
  return <Button className="reset-all-settings" onClick={() => void (async () => { if (await desktop.confirm('恢复软件默认设置？将重置主题、界面缩放、字体、排版、布局和目标/备份间隔。小说、备份与 AI 连接不会删除。')) w.updatePreferences({ ...defaultPreferences }) })()}><RotateCcw size={15} />恢复软件默认设置</Button>
}
export function InterfaceSettings({ w }: { w: Workspace }) {
  const prefs = w.boot!.preferences
  return <section className="interface-settings"><div className="settings-section-title"><h2>界面字体与缩放</h2><Button onClick={() => w.updatePreferences({ uiFontFamily: defaultPreferences.uiFontFamily, uiZoom: 1 })}><RotateCcw size={13} />恢复默认</Button></div><p className="muted">菜单、按钮、列表与设置使用界面字体；正文排版独立设置。</p><FontSettings w={w} field="uiFontFamily" /><Field label="界面缩放"><div className="ui-zoom-control"><Button shortcut="zoomOut" aria-label="缩小界面" onClick={() => w.updatePreferences({ uiZoom: Math.max(.75, Math.round((prefs.uiZoom - .1) * 100) / 100) })}><Minus size={16} /></Button><select aria-label="界面缩放比例" value={prefs.uiZoom} onChange={e => w.updatePreferences({ uiZoom: Number(e.target.value) })}>{Array.from(new Set([.75,.8,.9,1,1.1,1.25,1.5,1.75,prefs.uiZoom])).sort((a,b)=>a-b).map(n => <option key={n} value={n}>{Math.round(n*100)}%{n===1 ? ' · 默认' : ''}</option>)}</select><Button shortcut="zoomIn" aria-label="放大界面" onClick={() => w.updatePreferences({ uiZoom: Math.min(1.75, Math.round((prefs.uiZoom + .1) * 100) / 100) })}><Plus size={16} /></Button><Button shortcut="zoomReset" onClick={() => w.updatePreferences({ uiZoom: 1 })}>重置 100%</Button></div></Field><p className="muted">界面放大 / 缩小：{shortcutLabel(prefs.shortcuts.zoomIn)} / {shortcutLabel(prefs.shortcuts.zoomOut)}；重置：{shortcutLabel(prefs.shortcuts.zoomReset)}。</p></section>
}
export function ProseSettings({ w }: { w: Workspace }) {
  const prefs = w.boot!.preferences, change = w.updatePreferences
  return <section><div className="settings-section-title"><h2>正文排版</h2><Button onClick={() => change(proseDefaults)}><RotateCcw size={13} />恢复默认排版</Button></div><div className="settings-fields"><FontSettings w={w} />{([['fontSize','字号',10,96,1],['lineHeight','行距',1.3,2.8,.1],['contentWidth','正文宽度',480,1280,20],['paragraphGap','段落间距',0,36,2]] as const).map(([key,label,min,max,step]) => <Field label={label} key={key}><div className="typesetting-control"><input aria-label={label} type="range" min={min} max={max} step={step} value={prefs[key]} onChange={e => change({ [key]: Number(e.target.value) })} /><output>{prefs[key]}{key === 'fontSize' || key === 'contentWidth' ? ' px' : ''}</output><button type="button" className="parameter-reset" aria-label={'恢复默认' + label} title={'默认：' + defaultPreferences[key]} disabled={prefs[key] === defaultPreferences[key]} onClick={() => change({ [key]: defaultPreferences[key] })}><RotateCcw size={14} /></button></div></Field>)}<label className="checkbox-line"><input type="checkbox" checked={prefs.indent} onChange={e => change({ indent: e.target.checked })} />正文显示段首缩进</label><p className="muted">默认：宋体 20 px，行距 1.9，宽度 760 px，段距 14。缩进不改变原文字符。</p></div></section>
}
