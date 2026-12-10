import { useId } from 'react'
import { Minus, Plus } from 'lucide-react'
import { readingDefaults, textStyle, writingDefaults, type ReadingLayout, type TextLayout } from './text-layout'

function LayoutSlider({ label, ariaLabel, value, min, max, step, unit = '', onChange }: {
  label: string; ariaLabel?: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (value: number) => void
}) {
  const id = useId()
  return <div className="layout-slider">
    <label htmlFor={id}>{label}<output>{value}{unit}</output></label>
    <input id={id} type="range" aria-label={ariaLabel || label} min={min} max={max} step={step} value={value}
      onChange={event => onChange(Number(event.target.value))} />
  </div>
}

export function TextAppearance({ layout, onChange, kind }: {
  layout: TextLayout; onChange: (layout: TextLayout) => void; kind: 'read' | 'write'
}) {
  const reading = kind === 'read'
  const label = reading ? '阅读' : '写作'
  return <div className="text-layout-fields">
    <div className="font-controls">
      <div className="choices font-choices" aria-label={label + '字体'}>
        <button type="button" aria-pressed={layout.face === 'serif'} onClick={() => onChange({ ...layout, face: 'serif' })}>衬线</button>
        <button type="button" aria-pressed={layout.face === 'sans'} onClick={() => onChange({ ...layout, face: 'sans' })}>无衬线</button>
      </div>
      <div className="font-stepper" aria-label={label + '字号'}>
        <button type="button" aria-label={'减小' + label + '字号'} disabled={layout.font <= 15} onClick={() => onChange({ ...layout, font: layout.font - 1 })}><Minus size={17} /></button>
        <output aria-label={label + '字号'}>{layout.font}</output>
        <button type="button" aria-label={'增大' + label + '字号'} disabled={layout.font >= 32} onClick={() => onChange({ ...layout, font: layout.font + 1 })}><Plus size={17} /></button>
      </div>
    </div>
    <div className="appearance-preview" style={textStyle(layout)} aria-label="排版预览">窗边还留着一点亮光。<br />潮声顺着石阶退下去。</div>
    <div className="text-layout-ranges">
      <LayoutSlider label="行距" ariaLabel={label + '行距'} value={layout.height} min={1.4} max={2.2} step={.01} onChange={height => onChange({ ...layout, height })} />
      <LayoutSlider label="边距" ariaLabel={label + '边距'} value={layout.margin} min={12} max={38} step={1} unit=" px" onChange={margin => onChange({ ...layout, margin })} />
    </div>
    {!reading && <button className="secondary appearance-reset" onClick={() => onChange({ ...writingDefaults })}>恢复默认写作排版</button>}
  </div>
}

export function ReadingAppearance({ layout, onChange }: { layout: ReadingLayout; onChange: (layout: ReadingLayout) => void }) {
  return <>
    <div className="choices reading-modes" aria-label="正文排版">
      {([['auto', '自动'], ['prose', '小说'], ['lines', '保留换行']] as const).map(([mode, text]) => <button type="button"
        className="layout-mode" key={mode} aria-pressed={layout.mode === mode} onClick={() => onChange({ ...layout, mode })}>{text}</button>)}
    </div>
    <TextAppearance kind="read" layout={layout} onChange={value => onChange({ ...layout, ...value })} />
    <LayoutSlider label="段距" ariaLabel="阅读段距" value={layout.gap} min={.2} max={1.2} step={.05}
      onChange={gap => onChange({ ...layout, gap })} />
    <button type="button" className="secondary appearance-reset" onClick={() => onChange({ ...readingDefaults })}>恢复默认阅读排版</button>
  </>
}
