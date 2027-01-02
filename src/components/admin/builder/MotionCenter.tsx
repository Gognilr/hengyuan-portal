'use client'

import React, { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, Check, ChevronDown, ChevronRight, Circle, CircleCheck, CircleHelp, CirclePause, CirclePlay,
  Eye, Image as Photo, Info, Layers, Maximize, Minimize, Monitor, Pause, Play, RotateCcw, SlidersHorizontal,
  Smartphone, Tablet, Timer, Undo2,
} from 'lucide-react'
import { motionOptions, resolveBlockMotion, resolveMotion, type MotionKey } from '../../../lib/motion/options'
import { MotionStage, type MotionControls, type MotionState } from '../../blocks/motion/MotionStage'
import { blockTitle } from './BlockInspector'
import type { EditableBlock, Locale, Motion } from './contracts'
import { Notice } from './ui'
import c from './motion-center.module.css'

type Props = {
  block: EditableBlock
  locale: Locale
  initialWidth: number
  allowed: readonly MotionKey[]
  preview: (width: number, height: number) => React.ReactNode
  onApply: (motion: Motion) => void
  onClose: () => void
  disabled?: boolean
}
type Key = Motion['key']
type Trials = Partial<Record<Key, Motion>>
type Fallback = 'none' | 'weak' | 'reduced'
type View = 'effect' | 'still' | 'compare'
const devices = [[1440, '电脑', Monitor], [768, '平板', Tablet], [390, '手机', Smartphone]] as const
const purposes = { off:'直接显示全部内容', reveal:'依次展开产业索引', strata:'展示材料剖面层次', ribbon:'品牌首屏曲面循环' }
const playback = { still:'静帧', playing:'播放中', paused:'已暂停', ended:'已结束' }
const label = (key: Key) => key === 'off' ? '静态画面' : motionOptions[key].label
const duration = (m: Motion) => m.key === 'off' ? 0 :
  m.key === 'ribbon' ? m.periodMs ?? motionOptions.ribbon.duration : motionOptions[m.key].duration
const seconds = (ms: number) => Number.isFinite(ms) ? (ms / 1000).toFixed(2) : '—'
const trigger = (key: Key, materialIndex: boolean) => key === 'off' ? '直接显示' :
  materialIndex && key === 'strata' ? '选中材料后' : motionOptions[key].loops ? '进入视野后循环' : '首次进入视野'

// Only the registered loop accepts a period. Playback speed and device simulations are local.
function settings(key: Key, existing?: Motion): Motion {
  if (key === 'off') return { key, version:1 }
  return {
    key, version:motionOptions[key].version, mobile:existing?.mobile ?? 'reduce', intensity:existing?.intensity ?? 1,
    ...(key === 'ribbon' ? { periodMs:existing?.periodMs ?? motionOptions[key].duration } : {}),
  }
}

function SymbolArt({ effect }: { effect: Key }) {
  return <span className={c.figure} data-effect={effect} aria-hidden="true">
    <svg viewBox="0 0 80 60" fill="currentColor">
      {effect === 'off' && <>
        <rect opacity=".18" x="14" y="11" width="52" height="38" rx="3" />
        <path d="M20 39 32 26 40 34 49 22 60 39Z" /><circle cx="24" cy="21" r="4" />
      </>}
      {effect === 'reveal' && [12,24,36,48,60].map((x,i) =>
        <path key={x} opacity={.19 + i * .2} d={'M' + x + ' 19l9-6v29l-9 6Z'} />)}
      {effect === 'strata' && [37,28,19].map((y,i) =>
        <path key={y} opacity={.25 + i * .32} d={'M13 ' + y + 'l27-13 27 13-27 13Z'} />)}
      {effect === 'ribbon' && [0,1,2,3,4,5,6,7].map(i =>
        <path key={i} fill="none" stroke="currentColor" strokeWidth="1.3" opacity={1 - i / 10}
          d={['M5',23 + 3*i,'C27',-6 + 4*i,45,76 - 3*i,75,13 + 2*i].join(' ')} />)}
    </svg>
  </span>
}

// The signed content never shares a canvas with the decorative effect. Keep its
// frame mounted while scrubbing, changing speed or opening the advanced panel.
const Poster = memo(function Poster({ preview, width }: Pick<Props,'preview'> & { width:number }) {
  const host = useRef<HTMLDivElement>(null)
  const [height,setHeight] = useState(0)
  useLayoutEffect(() => {
    const el = host.current!
    const measure = () => setHeight(el.clientHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return <div className={c.poster} ref={host}>{height > 0 && preview(width,height)}</div>
})

function Timeline({ motion, fraction, state, seek }: {
  motion: Motion; fraction: number; state: MotionState; seek: (position: number) => void
}) {
  const ms = duration(motion)
  const still = state === 'still'
  return <div className={c.timeline}>
    <div className={c.labels}>
      <div><Layers size={15} />图层</div>
      <div><Photo size={15} />区块内容</div>
      <div><Layers size={15} />{label(motion.key)}</div>
      <div><Timer size={15} />播放进度</div>
    </div>
    <div className={c.time}>
      <div className={c.ticks}>
        {[0,1,2,3,4,5,6].map(i => {
          const point = i === 0 ? '首帧' : i === 3 ? '中帧' : i === 6 ? '末帧' : '跳转'
          const caption = seconds(ms * i / 6)
          return <button key={i} type="button" disabled={still} aria-label={point + ' ' + caption + ' 秒'}
            title={point} onClick={() => seek(i / 6)}>{caption}</button>
        })}
      </div>
      <div className={c.bars}>
        <div>持续显示</div>
        <div>{still ? '静态后备' : purposes[motion.key]}</div>
        <div style={{ backgroundSize:fraction * 100 + '% 100%' }}>{playback[state]}</div>
        <input type="range" aria-label="时间轴" aria-valuetext={seconds(ms * fraction) + ' 秒'}
          min={0} max={1000} step={1} disabled={still} value={Math.round(fraction * 1000)}
          onChange={e => seek(e.currentTarget.valueAsNumber / 1000)} />
        <span className={c.playhead} style={{ left:fraction * 100 + '%' }} aria-hidden="true" />
      </div>
    </div>
  </div>
}

type PlayerProps = Pick<Props,'locale'|'preview'|'disabled'> & {
  title: string; choices: Key[]; trials: Trials; motion: Motion; advanced: boolean; fallback: Fallback
  materialIndex: boolean
  select: (key: Key) => void; expanded: boolean; expand: () => void; initialWidth: number
  view: View; setView: (view: View) => void
}

function Player({ title, choices, trials, motion, advanced, locale, preview, fallback, select, expanded, expand,
  initialWidth, view, setView, disabled, materialIndex }: PlayerProps) {
  const [width,setWidth] = useState(initialWidth <= 680 ? 390 : initialWidth <= 1100 ? 768 : 1440)
  const [speed,setSpeed] = useState<1|0.5>(1)
  const controls = useRef<MotionControls | null>(null)
  const key = motion.key
  const comparison = !advanced && view === 'compare'
  const shown = advanced || view !== 'still'
  const config = useMemo(() => shown ? resolveMotion(motion).motion : null, [shown, motion])
  const token = JSON.stringify([config,width,fallback])
  const [frame,setFrame] = useState<{ token:string; fraction:number; state:MotionState }>()
  const onFrame = useCallback((fraction:number, state:MotionState) => {
    setFrame({ token, fraction, state })
  }, [token])
  // Keep the clock suspended until the signed block has supplied its theme.
  const editor = useMemo(() => ({
    width, fallback:disabled ? 'waiting' as const : fallback, speed, controls, onFrame,
  }), [width,disabled,fallback,speed,onFrame])
  const { fraction,state } = frame?.token === token ? frame : { fraction:0, state:'still' as const }
  const playing = state === 'playing'
  const still = state === 'still'
  const ms = config?.periodMs ?? 0
  const playLabel = playing ? '暂停' : state === 'ended' ? '重播' : '播放'
  const PlayIcon = advanced ? (playing ? Pause : Play) : (playing ? CirclePause : CirclePlay)
  const play = <button type="button" aria-label={playLabel} title={playLabel} disabled={still} className={c.play}
    onClick={() => playing ? controls.current?.pause() : controls.current?.play()}>
    <PlayIcon size={advanced ? 16 : 24} />
  </button>
  const replay = <button type="button" aria-label="从头播放" title="从头播放" disabled={still} onClick={() => {
    controls.current?.seek(0)
    controls.current?.play()
  }}><RotateCcw size={17} /></button>
  const zoom = <button type="button" aria-label={expanded ? '还原预览' : '放大预览'} onClick={expand}>
    {expanded ? <Minimize size={17} /> : <Maximize size={17} />}
  </button>
  const device = devices.find(([n]) => width === n) ?? devices[0]
  const Device = device[2]
  const fallbackLabel = fallback === 'weak' ? '弱机静帧' : fallback === 'reduced' ? '减弱动态静帧' :
    width === 390 && motion.mobile === 'off' ? '手机静帧' : '静态画面'
  return <section className={c.stage} aria-label="动效试看">
    <div className={c.head}>
      <div className={c.row}><h2 title={title}>{title}</h2>
        <span className={c.tag} data-trial={!advanced || undefined}>{advanced ? label(key) : '试看中'}</span>
      </div>
      {advanced ? <div className={c.deviceMenu}>
        <Device size={16} />{device[1]}预览<ChevronDown size={14} />
        <select value={width} aria-label="预览设备" onChange={e => setWidth(Number(e.target.value))}>
          {devices.map(([n,name]) => <option key={n} value={n}>{name}预览 · {n} px</option>)}
        </select>
      </div> : <div className={c.devices} role="group" aria-label="预览设备">
        {devices.map(([n,name,Icon]) => <button key={n} type="button" aria-pressed={width === n}
          aria-label={name + '预览 ' + n + ' px'} title={name + ' · ' + n + ' px'} onClick={() => setWidth(n)}>
          <Icon size={17} />
        </button>)}
      </div>}
    </div>
    <div className={c.mat} data-compare={comparison || undefined} data-width={width}>
      {(comparison ? choices : [key]).map((option,index) => {
        const active = key === option
        return <div className={c.shot} key={index === 0 ? 'main' : option} data-selected={active || undefined}>
          {comparison && <button type="button" aria-pressed={active} onClick={() => select(option)}>
            <SymbolArt effect={option} />
            <span className={c.caption}>{label(option)}
              <small>{option === 'off' ? '直接显示 · 无效果脚本' :
                trigger(option,materialIndex) + ' · ' + seconds(duration(trials[option] ?? settings(option))) + ' 秒 · 预算 45 KiB'}</small>
            </span>
            <span>{active ? playback[state] : '静帧'}</span>
          </button>}
          <Poster width={width} preview={preview} />
          {active && config && <div className={c.plane}>
            <MotionStage motion={config} lang={locale} editor={editor} />
          </div>}
        </div>
      })}
    </div>
    {advanced ? <>
      <div className={c.transport}>
        <div className={c.row}>{replay}{play}<b>{seconds(ms * fraction)} <em>/ {seconds(ms)} 秒</em></b></div>
        <div className={c.row}>
          <div className={c.segment} role="group" aria-label="试看速度">
            {([1,.5] as const).map(n => <button key={n} type="button" aria-pressed={speed === n}
              disabled={key === 'off'} onClick={() => setSpeed(n)}>{n}×</button>)}
          </div>
          {zoom}
        </div>
      </div>
      {config && <Timeline motion={motion} fraction={fraction} state={state} seek={n => controls.current?.seek(n)} />}
      {still && <div className={c.status} role="status">{fallbackLabel} · 保留区块原图和文字</div>}
    </> : <>
      <div className={c.control}>
        {play}<b>{still ? fallbackLabel : label(key)}</b><span>{seconds(ms)} 秒</span>
        <input type="range" aria-label="动效进度" aria-valuetext={seconds(ms * fraction) + ' 秒'}
          min={0} max={1000} step={1} disabled={still} value={Math.round(fraction * 1000)}
          onChange={e => controls.current?.seek(e.currentTarget.valueAsNumber / 1000)} />
        {replay}{zoom}
      </div>
      <footer className={c.compare}>
        <div className={c.segment} role="group" aria-label="比较画面">
          {([['effect','动效预览'],['still','静态画面'],['compare','同图比较']] as const).map(([mode,text]) =>
            <button key={mode} type="button" aria-pressed={mode === (key === 'off' && !comparison ? 'still' : view)}
              disabled={mode === 'effect' && key === 'off'} onClick={() => setView(mode)}>{text}</button>)}
        </div>
        <span>仅试看，尚未应用到楼层</span><span>未应用</span>
      </footer>
    </>}
  </section>
}

type PanelProps = {
  materialIndex: boolean
  motion: Motion
  change: (motion: Motion) => void
  fallback: Fallback
  setFallback: (fallback: Fallback) => void
}
function Simulation({ fallback, setFallback }: Pick<PanelProps, 'fallback'|'setFallback'>) {
  return <label className={c.field}>
    <span>后备试看</span>
    <select value={fallback} onChange={e => setFallback(e.target.value as Fallback)}>
      <option value="none">使用当前设备</option>
      <option value="weak">模拟弱机</option>
      <option value="reduced">模拟系统减少动态</option>
    </select>
  </label>
}

function EffectList({ motion, change, choices, current, trials, select, fallback, setFallback, materialIndex }: PanelProps & {
  choices: Key[]; current: Key; trials: Trials; select: (key: Key) => void
}) {
  const [help,setHelp] = useState(false)
  const fixed = motion.key === 'off'
  const mobileStill = fixed || motion.mobile === 'off'
  return <section className={c.panel} aria-label="选择效果">
    <div className={c.head}><h2>选择效果</h2><span>{choices.length} 种</span></div>
    <div className={c.list}>
      {choices.map(key => {
        const selected = key === motion.key
        const ms = duration(trials[key] ?? settings(key))
        return <button key={key} className={c.option} type="button" aria-pressed={selected}
          onClick={() => select(key)}>
          <SymbolArt effect={key} />
          <span className={c.caption}>
            <span><strong>{label(key)}</strong>
              {key === current && <span className={c.tag} data-current>当前</span>}
              {key !== 'off' && <span>{seconds(ms)} 秒</span>}
            </span>
            <small>{purposes[key]}</small>
          </span>
          {selected ? <CircleCheck size={17} /> : <Circle size={17} />}
        </button>
      })}
    </div>
    <div className={c.prefs}>
      <div className={c.split}><h3>兼容性</h3>
        <button type="button" aria-expanded={help} onClick={() => setHelp(!help)}><CircleHelp size={15} />说明</button>
      </div>
      <div className={c.split}>手机使用静态画面
        <button className={c.toggle} type="button" role="switch" aria-label="手机使用静态画面"
          disabled={fixed} aria-checked={mobileStill}
          onClick={() => change({ ...motion, mobile:mobileStill ? 'reduce' : 'off' })} />
      </div>
      <div className={c.split}>跟随系统减少动态
        <button type="button" className={c.toggle} role="switch" aria-checked="true" disabled
          aria-label="跟随系统减少动态，始终开启" />
      </div>
      <div className={c.summary}>
        设备不支持动效时，保留原图和完整文字。
        <div>{trigger(motion.key,materialIndex)} · {fixed ? '无效果脚本' : '单效果脚本预算 ≤ 45 KiB（gzip）'}</div>
      </div>
      {help && <div className={c.explanation}>
        <div>电脑、平板和手机只加载选中效果。静态画面不加载效果脚本。弱机、系统减少动态或加载超过 2 秒时使用静帧。</div>
        <Simulation fallback={fallback} setFallback={setFallback} />
      </div>}
    </div>
  </section>
}

function Curve({ effect }: { effect: MotionKey }) {
  const path = effect === 'ribbon' ? 'M6 47L264 6' :
    effect === 'strata' ? 'M6 47Q135 -35 264 47' : 'M6 47C58 8 91 6 264 6'
  return <div className={c.field}>
    <span>{effect === 'strata' ? '分层变化' : '速度变化'}</span>
    <div className={c.ease}>
      <svg viewBox="0 0 270 54" preserveAspectRatio="none" aria-hidden="true">
        <path stroke="var(--qy-accent-50)" strokeDasharray="3 3" fill="none" d="M0 23H270M45 0V54M90 0V54M135 0V54M180 0V54M225 0V54" />
        <path fill="color-mix(in srgb, var(--qy-accent-50) 49%, transparent)" d={path + 'V47Z'} />
        <path fill="none" stroke="var(--qy-accent)" strokeWidth="2" d={path} />
        <circle cx="6" cy="47" r="3.4" fill="var(--qy-accent)" />
        <circle cx="264" cy={effect === 'strata' ? 47 : 6} r="3.4" fill="var(--qy-accent)" />
      </svg>
      <div>{effect === 'ribbon' ? '匀速循环' : effect === 'strata' ? '展开后收拢' : '先快后慢'}</div>
    </div>
  </div>
}

function Parameters({ title, motion, change, fallback, setFallback, materialIndex }: PanelProps & { title:string }) {
  const { key, intensity, periodMs } = motion
  const issue = resolveMotion(motion).issue
  return <section className={c.panel} aria-label="动效设置">
    <div className={c.head}>
      <h2>动效设置</h2>
      <button type="button" onClick={() => { change(settings(key)); setFallback('none') }}>
        <Undo2 size={16} />恢复默认
      </button>
    </div>
    <div className={c.options}>
      <div className={c.field}>
        <span>触发时机</span>
        <div className={c.readonly}><Eye size={16} />{trigger(key,materialIndex)}</div>
      </div>
      {key !== 'off' && <>
        {key === 'ribbon' ? <div className={c.field}>
          <span>循环周期（毫秒）</span>
          <div className={c.slider}>
            <input type="range" min={500} max={30000} step={1} aria-label="调节循环周期"
              value={Number.isFinite(periodMs) ? periodMs : motionOptions.ribbon.duration}
              onChange={e => change({ ...motion, periodMs:e.currentTarget.valueAsNumber })} />
            <input type="number" aria-label="周期（毫秒）" min={500} max={30000} step={1}
              aria-invalid={issue === 'periodMs'} value={Number.isFinite(periodMs) ? periodMs : ''}
              onChange={e => change({ ...motion, periodMs:e.currentTarget.valueAsNumber })} />
          </div>
          {issue === 'periodMs' && <small role="alert">请输入 500 至 30000 之间的整数。</small>}
        </div> : <div className={c.field}>
          <span>播放时长</span>
          <div className={c.slider}>
            <input type="range" disabled min={0} max={1200} value={duration(motion)} aria-label="固定播放时长（毫秒）" />
            <b>{seconds(duration(motion))} 秒</b>
          </div>
        </div>}
        <div className={c.field}>
          <span className={c.split}>动效强度
            <input type="number" min={0} max={1} step="any" aria-label="动效强度" aria-invalid={issue === 'intensity'}
              value={Number.isFinite(intensity) ? intensity : ''}
              onChange={e => change({ ...motion, intensity:e.currentTarget.valueAsNumber })} />
          </span>
          <div className={c.segment} role="group" aria-label="强度预设">
            {([[.25,'轻微'],[.5,'适中'],[1,'明显']] as const).map(([value,text]) =>
              <button key={value} type="button" aria-pressed={intensity === value}
                onClick={() => change({ ...motion, intensity:value })}>{text}</button>)}
          </div>
          {issue === 'intensity' && <small role="alert">请输入 0 至 1 之间的强度。</small>}
        </div>
        <Curve effect={key} />
        <div className={c.cut} />
        <label className={c.field}><span>手机端</span>
          <select value={motion.mobile} onChange={e => change({ ...motion, mobile:e.target.value as Motion['mobile'] })}>
            <option value="inherit">继承电脑效果</option>
            <option value="reduce">减弱动效</option>
            <option value="off">保持静态</option>
          </select>
        </label>
        <div className={c.row}><Check className={c.checked} size={16} strokeWidth={3} />尊重系统的减少动态设置</div>
        <Simulation fallback={fallback} setFallback={setFallback} />
      </>}
      <div className={c.note}><Info size={16} /><span>仅应用到「{title}」楼层。播放失败时显示原图和文字。</span></div>
    </div>
  </section>
}

export function MotionCenter(props: Props) {
  return <Center key={JSON.stringify([props.block.blockKey,props.locale])} {...props} />
}

function Center({ block, locale, initialWidth, preview, allowed, onApply, onClose, disabled }: Props) {
  const choices: Key[] = ['off', ...new Set(allowed)]
  const title = blockTitle(block)
  const check = (motion: Motion | undefined) => resolveBlockMotion(motion,block.blockType,block.variant,block.source)
  const unavailable = !!block.motion && (!!check(block.motion).issue || !choices.includes(block.motion.key))
  const current = unavailable ? 'off' : block.motion?.key ?? 'off'
  const [selected,setSelected] = useState<Key>(current)
  const [trials,setTrials] = useState<Trials>(() => ({ [current]:settings(current,block.motion) }))
  const motion = trials[selected] ?? settings(selected)
  function change(next: Motion) {
    setTrials(previous => ({ ...previous, [next.key]:next }))
  }
  const [advanced,setAdvanced] = useState(false)
  const [expanded,setExpanded] = useState(false)
  const [view,setView] = useState<View>('effect')
  const [fallback,setFallback] = useState<Fallback>('none')
  const heading = useRef<HTMLHeadingElement>(null)
  const primary = useRef<HTMLButtonElement>(null)
  const returning = useRef(false)
  const applicable = choices.includes(motion.key) && !check(motion).issue
  useLayoutEffect(() => {
    if (returning.current) primary.current?.focus()
    else heading.current?.focus()
    returning.current = false
  }, [advanced])
  function select(key: Key) {
    if (!choices.includes(key)) return
    if (view !== 'compare') setView('effect')
    setSelected(key)
  }
  function back() {
    if (expanded) return setExpanded(false)
    if (!advanced) return onClose()
    returning.current = true
    setAdvanced(false)
  }
  function proceed() {
    if (!advanced) {
      setExpanded(false)
      setAdvanced(true)
    } else if (!disabled && applicable) onApply(settings(motion.key,motion))
  }
  const materialIndex = block.blockType === 'contentList' && block.source === 'products'
  const panel = { motion, change, fallback, setFallback, materialIndex }
  return <section className={c.center} data-advanced={advanced || undefined} data-expanded={expanded || undefined}
    aria-label={advanced ? '页面动效编辑' : '动效中心'}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.defaultPrevented || (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229)) return
      if (e.key === 'Escape') { e.preventDefault(); back() }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') e.preventDefault()
    }}>
    <div className={c.heading}>
      <div>
        <div className={c.crumb}>页面设计<ChevronRight size={13} />{advanced ? '动效中心' : title}</div>
        <h1 ref={heading} tabIndex={-1}>{advanced ? '页面动效编辑' : '动效中心'}</h1>
      </div>
      <div className={c.actions}>
        <button type="button" onClick={back} aria-label={expanded ? '还原预览' : advanced ? '返回动效中心' : '返回画布'}>
          <ArrowLeft size={17} /><span>{expanded ? '还原预览' : advanced ? '返回动效中心' : '返回画布'}</span>
        </button>
        <button type="button" ref={primary} className={c.primary} onClick={proceed}
          disabled={advanced && (disabled || !applicable)}>
          {advanced ? <><Check size={17} />应用到楼层</> : <><SlidersHorizontal size={17} />调整动效</>}
        </button>
      </div>
    </div>
    {unavailable && <Notice tone="warning">原效果不可用，已退回静态画面。仅试看不会改动原区块。</Notice>}
    <div className={c.grid}>
      <Player title={title} choices={choices} trials={trials} motion={choices.includes(motion.key) ? motion : settings('off')}
        advanced={advanced} locale={locale} preview={preview} fallback={fallback} select={select}
        expanded={expanded} expand={() => setExpanded(!expanded)} initialWidth={initialWidth}
        view={view} setView={setView} disabled={disabled} materialIndex={materialIndex} />
      {advanced ? <Parameters {...panel} title={title} /> :
        <EffectList {...panel} choices={choices} current={current} trials={trials} select={select} />}
    </div>
  </section>
}
