import { forwardRef, memo, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import type { CSSProperties, FormEvent, KeyboardEvent } from 'react'
import { q, type Rational } from '../domain/rational'
import type { SceneEvent, Simulation } from '../domain/simulation'
import { compact, exact, parseTime } from './labels'
import { pausedReading, readingScale } from './readings'
import { Glyph } from './Glyph'
import { centeredWindow, clampTime, fractionSteps, fromSlider, rulerTicks, samplePlayback, toSlider } from './transport'
import type { Direction, Interval, TimeInput } from './transport'
import './timeline.css'

export interface TimelineHandle { seek: (time: TimeInput) => void }
interface Props { simulation: Simulation; onTime: (time: Rational, playing: boolean) => void; events?: readonly SceneEvent[]; eventLabel?: (event: SceneEvent) => string }
const emptyEvents: readonly SceneEvent[] = []
const speeds = [0.25, 0.5, 1, 2, 5, 10, 30]
const zero = q(0)

const RulerMarks = memo(function RulerMarks({window, times}: {window: Interval; times: Rational[]}) {
  const labelScale = useDisplayLabelScale()
  const labels = useRef<HTMLDivElement>(null)
  const [divisions, setDivisions] = useState(5)
  useLayoutEffect(() => {
    const element = labels.current
    if (!element) return
    const measure = () => setDivisions(Math.max(2, Math.min(5, Math.floor(element.clientWidth / (57 * labelScale)))))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [labelScale])
  const ticks = rulerTicks(window, divisions)
  return <>
    <div className="mt-ticks" ref={labels} aria-hidden="true">{ticks.map(time =>
      <span key={time.toString()} style={{left: toSlider(time, window) / 100 + '%'}}>{compact(time)}</span>)}</div>
    <div className="mt-markers" aria-hidden="true">{times.filter(t => t.cmp(window.start) > 0 && t.cmp(window.end) < 0)
      .map(t => <i key={t.toString()} style={{left: toSlider(t, window) / 100 + '%'}} />)}</div>
  </>
})

interface EventGroup {time: Rational; labels: string[]}
const EventLabels = memo(function EventLabels({groups, window, seek}: {
  groups: EventGroup[]; window: Interval; seek: (time: Rational) => void
}) {
  const disclosure = useRef<HTMLDetailsElement>(null)
  const visible = groups.filter(group => group.time.cmp(window.start) >= 0 && group.time.cmp(window.end) <= 0)
  const first = visible.find(group => group.time.cmp(0) > 0) ?? visible[0]
  if (!first) return null
  function label(group: EventGroup) { return exact(group.time) + ' мин · ' + group.labels.join(', ') }
  return <details ref={disclosure} className="mt-event-labels">
    <summary title={label(first)}><i aria-hidden="true"/><span>{label(first)}</span><Glyph name="down" /></summary>
    <div className="mt-event-list">{visible.map(group => <button type="button" key={group.time.toString()}
      onClick={() => { seek(group.time); if (disclosure.current) disclosure.current.open = false }}>{label(group)}</button>)}</div>
  </details>
})

interface Playback {
  modelStart: Rational
  realStart: number
  speed: number
  direction: Direction
  bounds: Interval
  repeating: boolean
}

export default forwardRef<TimelineHandle, Props>(function Timeline({simulation, onTime, events = emptyEvents, eventLabel}, ref) {
  const duration = simulation.duration
  const scale = useMemo(() => readingScale(duration), [duration])
  const whole = useMemo(() => ({start: zero, end: duration}), [duration])
  const [time, setTime] = useState(zero)
  const [direction, setDirection] = useState<Direction | null>(null)
  const [speed, setSpeed] = useState(5)
  const [step, setStep] = useState(q(1))
  const [stepText, setStepText] = useState('1')
  const [zoom, setZoom] = useState(1)
  const [window, setWindow] = useState<Interval>(whole)
  const [expanded, setExpanded] = useState(false)
  const [jumpText, setJumpText] = useState('0')
  const [range, setRange] = useState<Interval>(whole)
  const [repeat, setRepeat] = useState(false)
  const [aText, setAText] = useState('0')
  const [bText, setBText] = useState(duration.toString())
  const [error, setError] = useState('')
  const detailsId = useId()
  const current = useRef(time)
  const notify = useRef(onTime)
  const handle = useRef<number | null>(null)
  const active = useRef<Playback | null>(null)
  const viewport = useRef({window, zoom})
  useLayoutEffect(() => { notify.current = onTime }, [onTime])
  const updateWindow = useCallback((value: Interval, magnification: number) => {
    viewport.current = {window: value, zoom: magnification}
    setWindow(value)
    setZoom(magnification)
  }, [])
  const publish = useCallback((value: Rational, playing = false) => {
    current.current = value
    const view = viewport.current
    if (value.cmp(view.window.start) < 0 || value.cmp(view.window.end) > 0) {
      updateWindow(centeredWindow(value, duration, view.zoom), view.zoom)
    }
    setTime(value)
    notify.current(value, playing)
  }, [duration, updateWindow])
  const stop = useCallback(() => {
    active.current = null
    if (handle.current !== null) cancelAnimationFrame(handle.current)
    handle.current = null
    setDirection(null)
  }, [])
  const pause = useCallback(() => {
    const clock = active.current
    stop()
    if (clock) publish(samplePlayback(clock.modelStart, performance.now() - clock.realStart,
      clock.speed, clock.direction, clock.bounds, clock.repeating).time)
  }, [stop, publish])
  const seek = useCallback((value: TimeInput) => {
    stop()
    publish(clampTime(q(value), whole))
    setError('')
  }, [publish, stop, whole])
  useImperativeHandle(ref, () => ({seek}), [seek])

  useLayoutEffect(() => {
    stop()
    updateWindow(whole, 1)
    setRange(whole)
    setAText('0')
    setBText(duration.toString())
    setJumpText('0')
    setError('')
    setRepeat(false)
    publish(zero)
    return stop
  }, [simulation, duration, whole, stop, publish, updateWindow])
  useEffect(() => {
    function onVisibility() { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [pause])
  const eventGroups = useMemo(() => {
    const grouped = new Map<string, EventGroup>()
    for (const event of events) {
      if (event.time.cmp(0) < 0 || event.time.cmp(duration) > 0) continue
      const key = event.time.toString()
      const group = grouped.get(key) ?? {time: event.time, labels: []}
      const label = eventLabel?.(event) ?? 'Начало этапа'
      if (!group.labels.includes(label)) group.labels.push(label)
      grouped.set(key, group)
    }
    return [...grouped.values()].sort((a,b) => a.time.cmp(b.time))
  }, [events, duration, eventLabel])
  const eventTimes = useMemo(() => eventGroups.map(group => group.time), [eventGroups])

  function start(dir: Direction, pace: number) {
    const bounds = repeat ? range : whole
    let startTime = current.current
    if (dir === 1 && (startTime.cmp(bounds.start) < 0 || startTime.cmp(bounds.end) >= 0)) startTime = bounds.start
    if (dir === -1 && (startTime.cmp(bounds.end) > 0 || startTime.cmp(bounds.start) <= 0)) startTime = bounds.end
    stop()
    publish(startTime, true)
    const clock: Playback = {modelStart: startTime, realStart: performance.now(), direction: dir, speed: pace, bounds, repeating: repeat}
    active.current = clock
    setDirection(dir)
    function tick(stamp: number) {
      if (active.current !== clock) return
      const sample = samplePlayback(clock.modelStart, stamp - clock.realStart, pace, dir, bounds, repeat)
      publish(sample.time, !sample.finished)
      if (sample.finished) stop()
      else handle.current = requestAnimationFrame(tick)
    }
    handle.current = requestAnimationFrame(tick)
  }
  function play(dir: Direction) {
    if (direction === dir) return pause()
    if (direction) pause()
    start(dir, speed)
  }
  function changeSpeed(pace: number) {
    if (direction) pause()
    setSpeed(pace)
    if (direction) start(direction, pace)
  }
  function changeZoom(value: number) {
    updateWindow(centeredWindow(current.current, duration, value), value)
  }
  function moveStep(dir: Direction) { seek(current.current.add(step.mul(dir))) }
  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      moveStep(event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1)
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      seek(event.key === 'Home' ? whole.start : whole.end)
    }
  }
  function applyInput(event: FormEvent, action: () => void, message: string) {
    event.preventDefault()
    try { action(); setError('') } catch { setError(message) }
  }
  function getMinute(text: string) {
    const value = parseTime(text)
    if (value.cmp(0) < 0 || value.cmp(duration) > 0) throw new Error()
    return value
  }
  function setIntervalRepeat() {
    const start = getMinute(aText), end = getMinute(bText)
    if (start.cmp(end) >= 0) throw new Error()
    pause()
    setRange({start, end})
    setRepeat(true)
    if (current.current.cmp(start) < 0 || current.current.cmp(end) > 0) seek(start)
  }
  const prior = expanded && eventTimes.filter(t => t.cmp(time) < 0).at(-1)
  const next = expanded && eventTimes.find(t => t.cmp(time) > 0)
  const sliderValue = Math.round(toSlider(time, window))

  const timeLabel = direction ? scale.live(time) : pausedReading(time)
  function openExactTime() {
    pause()
    setExpanded(true)
    setJumpText(current.current.toString())
    requestAnimationFrame(() => document.getElementById(detailsId + '-jump')?.focus())
  }

  return <section className="mt-transport" aria-label="Управление временем">
    <div className="mt-ruler-row">
      <div className="mt-readout" style={{'--mt-digits': scale.width} as CSSProperties}><span className="mt-caption"><Glyph name="clock" />Время</span>
        <button type="button" className="mt-open-time" title="Открыть точное время" aria-label="Открыть точное время" onClick={openExactTime}>
          <output aria-live="off">{timeLabel} <small>мин</small></output>
        </button>
      </div>
      <div className="mt-ruler-column"><div className="mt-ruler">
        <RulerMarks window={window} times={eventTimes} />
        <input type="range" aria-label="Шкала времени" aria-valuetext={timeLabel + ' мин'} min="0" max={fractionSteps} step="1"
          style={{'--mt-progress': sliderValue / 100 + '%'} as CSSProperties}
          value={sliderValue} onKeyDown={keyboard} onChange={e => seek(fromSlider(Number(e.target.value), window))} />
      </div><EventLabels groups={eventGroups} window={window} seek={seek} /></div>
    </div>
    <div className="mt-controls">
      <div className="mt-play-group">
        <button type="button" className="mt-square" aria-label="Шаг назад" title={'Назад на ' + exact(step) + ' мин'} disabled={time.cmp(0) <= 0} onClick={() => moveStep(-1)}><Glyph name="back" /></button>
        <button type="button" className="mt-play" onClick={() => direction ? pause() : play(1)} aria-label={direction ? 'Пауза' : 'Воспроизвести'}>
          <Glyph name={direction ? 'pause' : 'play'} /><span>{direction ? 'Пауза' : 'Пуск'}</span>
        </button>
        <button type="button" className="mt-square" aria-label="Шаг вперёд" title={'Вперёд на ' + exact(step) + ' мин'} disabled={time.cmp(duration) >= 0} onClick={() => moveStep(1)}><Glyph name="next" /></button>
      </div>
      <button type="button" className="mt-reverse" aria-label="Воспроизвести назад" aria-pressed={direction === -1} title="Воспроизвести назад" onClick={() => play(-1)}><Glyph name="reverse" /><span>Реверс</span></button>
      <label className="mt-speed"><span>1 с =</span><select aria-label="Темп показа, минут за секунду" value={speed} onChange={e => changeSpeed(Number(e.target.value))}>
        {speeds.map(s => <option key={s} value={s}>{String(s).replace('.', ',')} мин</option>)}</select></label>
      <button type="button" className="mt-settings" aria-label="Настройки времени" title="Настройки времени" aria-controls={detailsId} aria-expanded={expanded}
        onClick={() => { if (!expanded) setJumpText(current.current.toString()); setExpanded(!expanded) }}>
        <Glyph name="adjust" /><span>Настройки</span></button>
    </div>
    {expanded && <div className="mt-details" id={detailsId}>
      <div className="mt-inputs">
        <form onSubmit={e => applyInput(e, () => seek(getMinute(jumpText)), 'Введите время от 0 до ' + exact(duration) + ' мин. Можно использовать дробь.')}>
          <label>Точное время, мин<input id={detailsId + '-jump'} type="text" value={jumpText} onChange={e => setJumpText(e.target.value)} /></label><button>Перейти</button>
        </form>
        <form onSubmit={e => applyInput(e, () => { const value = parseTime(stepText); if (value.cmp(0) <= 0) throw new Error(); setStep(value) }, 'Введите шаг больше нуля.')}>
          <label>Шаг, мин<input type="text" value={stepText} onChange={e => setStepText(e.target.value)} /></label><button>Задать шаг</button>
        </form>
        <label className="mt-zoom">Масштаб<select value={zoom} onChange={e => changeZoom(Number(e.target.value))}>
          {[1, 2, 4, 8, 16].map(z => <option value={z} key={z}>{z === 1 ? 'Вся шкала' : '×' + z}</option>)}</select></label>
      </div>
      <form className="mt-loop" onSubmit={e => applyInput(e, setIntervalRepeat, 'Метка А должна быть раньше Б, обе в пределах шкалы.')}>
        <div><label>А, мин<input value={aText} onChange={e => setAText(e.target.value)} /></label>
          <button type="button" title="Поставить А на текущее время" aria-label="Поставить А на текущее время" onClick={() => setAText(current.current.toString())}>А сюда</button></div>
        <div><label>Б, мин<input value={bText} onChange={e => setBText(e.target.value)} /></label>
          <button type="button" title="Поставить Б на текущее время" aria-label="Поставить Б на текущее время" onClick={() => setBText(current.current.toString())}>Б сюда</button></div>
        <button>Повторять А–Б</button>
        {repeat && <button type="button" onClick={() => {pause(); setRepeat(false)}}>Выключить повтор</button>}
      </form>
      {repeat && <span className="mt-repeat-info">Повтор от {exact(range.start)} до {exact(range.end)} мин · Длительность {exact(range.end.sub(range.start))} мин</span>}
      {eventTimes.length > 0 && <div className="mt-events"><span>События</span>
        <button type="button" disabled={!prior} onClick={() => prior && seek(prior)}>Предыдущее</button>
        <button type="button" disabled={!next} onClick={() => next && seek(next)}>Следующее</button>
      </div>}
      {error && <p className="mt-error" role="alert">{error}</p>}
    </div>}
  </section>
})
