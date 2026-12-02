import { tr } from '../i18n/messages'
import { forwardRef, memo, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import { reportTelemetry } from '../app/telemetry'
import type { CSSProperties, FormEvent, KeyboardEvent, ReactNode } from 'react'
import type { ProofMoment } from '../solver/evidence'
import { q, type Rational } from '../domain/rational'
import type { SceneEvent, Simulation } from '../domain/simulation'
import { displayUnit } from '../domain/units'
import { compact, editableTimeUnit, exact, minutesFromTimeUnit, parseTime, sceneTimeReading, sceneTimeTicks, timeInUnit, type SceneTimeUnit } from './labels'
import { pausedReading, readingScale } from './readings'
import { EventPicker, type EventGroup } from './EventPicker'
import { Glyph } from './Glyph'
import { centeredWindow, classroomIncrement, clampTime, fractionSteps, fromSlider, samplePlayback, toSlider } from './transport'
import type { Direction, Interval, TimeInput } from './transport'
import './timeline.css'

export interface TimelineHandle { seek: (time: TimeInput) => void; stepBy: (direction: Direction, bounds?: Interval) => void }
interface Props {
  simulation: Simulation
  onTime: (time: Rational, playing: boolean) => void
  events?: readonly SceneEvent[]
  eventLabel?: (event: SceneEvent) => string
  stageOrigin?: (event: SceneEvent) => string
  proofMoments?: readonly ProofMoment[]
  onMoment?: (moment: ProofMoment) => void
  graphTimeControl?: boolean
  eventChoice?: ReactNode
  timeUnit?: SceneTimeUnit
}
const noMoments: readonly ProofMoment[] = []
const emptyEvents: readonly SceneEvent[] = []
const fixedSpeeds = ['0.25', '0.5', '1', '2', '5', '10', '30'].map(id => ({id, pace:q(id)}))
const fixedDaySpeeds = fixedSpeeds.map(({pace}) => {
  const minutes = minutesFromTimeUnit(pace, 'd')
  return {id:minutes.toString(), pace:minutes}
})
const zero = q(0)

const RulerMarks = memo(function RulerMarks({window, groups, timeUnit}: {window: Interval; groups: EventGroup[]; timeUnit: SceneTimeUnit}) {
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
  const ticks = sceneTimeTicks(window, divisions, timeUnit)
  return <>
    <div className="mt-ticks" ref={labels} aria-hidden="true">{ticks.map(time =>
      <span key={time.toString()} style={{left: toSlider(time, window) / 100 + '%'}}>{compact(timeInUnit(time, timeUnit))}</span>)}</div>
    <div className="mt-markers" aria-hidden="true">{groups.filter(({time, moment}) =>
      moment ? time.cmp(window.start) >= 0 && time.cmp(window.end) <= 0 : time.cmp(window.start) > 0 && time.cmp(window.end) < 0)
      .map(({time,moment}) => <i key={time.toString()} data-proof={moment ? true : undefined}
        style={{left: toSlider(time, window) / 100 + '%'}} />)}</div>
  </>
})

function repeatLabel(range: Interval, timeUnit: SceneTimeUnit) {
  return tr('Повтор от {{0}} до {{1}}', 'Loop from {{0}} to {{1}}',
    exact(timeInUnit(range.start, timeUnit)), sceneTimeReading(range.end, timeUnit))
}

const RepeatBand = memo(function RepeatBand({range, window, id, timeUnit}: {range: Interval; window: Interval; id: string; timeUnit: SceneTimeUnit}) {
  const before = range.end.cmp(window.start) < 0
  const after = range.start.cmp(window.end) > 0
  const start = toSlider(clampTime(range.start, window), window) / 100
  const end = toSlider(clampTime(range.end, window), window) / 100
  return <div className="mt-repeat-scale">
    <p id={id}>{repeatLabel(range, timeUnit)}{before ? tr(' · левее шкалы', ' · before the visible range') : after ? tr(' · правее шкалы', ' · after the visible range') : ''}</p>
    {!before && !after && <span aria-hidden="true" className="mt-repeat-band"
      data-start={range.start.cmp(window.start) >= 0 ? 'visible' : 'clipped'}
      data-end={range.end.cmp(window.end) <= 0 ? 'visible' : 'clipped'}
      style={{left:start + '%', right:(100 - end) + '%'}} />}
  </div>
})

interface Playback {
  modelStart: Rational
  realStart: number
  speed: Rational
  direction: Direction
  bounds: Interval
  repeating: boolean
}

export default forwardRef<TimelineHandle, Props>(function Timeline({simulation, onTime, events = emptyEvents, eventLabel, stageOrigin, proofMoments = noMoments, onMoment, eventChoice, graphTimeControl, timeUnit = 'min'}, ref) {
  const duration = simulation.duration
  const unit = displayUnit(timeUnit)
  const inputUnit = editableTimeUnit(timeUnit)
  const inputUnitLabel = displayUnit(inputUnit)
  const inputText = useCallback((minutes: Rational) => timeInUnit(minutes, inputUnit).toString(), [inputUnit])
  const scale = useMemo(() => readingScale(timeInUnit(duration, timeUnit)), [duration, timeUnit])
  const whole = useMemo(() => ({start: zero, end: duration}), [duration])
  const [time, setTime] = useState(zero)
  const [clock, setClock] = useState<Playback | null>(null)
  const direction = clock?.direction ?? null
  const increment = useMemo(() => timeUnit === 'd'
    ? minutesFromTimeUnit(classroomIncrement(timeInUnit(duration, timeUnit)), timeUnit) : classroomIncrement(duration), [duration, timeUnit])
  const [customSpeed, setCustomSpeed] = useState<typeof fixedSpeeds[number]>()
  const speed = customSpeed?.pace ?? increment
  const speedOptions = useMemo(() => {
    const options = [...(timeUnit === 'd' ? fixedDaySpeeds : fixedSpeeds)]
    for (const pace of [increment.div(2), increment, increment.mul(2)]) {
      if (!options.some(option => option.pace.cmp(pace) === 0)) options.push({id:pace.toString(), pace})
    }
    if (customSpeed && !options.some(option => option.id === customSpeed.id)) options.push(customSpeed)
    return options.sort((a, b) => a.pace.cmp(b.pace))
  }, [increment, customSpeed, timeUnit])
  const paceLabel = {
    s: tr('Секунд сцены за секунду показа', 'Scene seconds per second of playback'),
    min: tr('Минут сцены за секунду показа', 'Scene minutes per second of playback'),
    d: tr('Суток сцены за секунду показа', 'Scene days per second of playback'),
  }[timeUnit]
  const [customStep, setCustomStep] = useState<Rational>()
  const step = customStep ?? increment
  const [stepDraft, setStepDraft] = useState<string>()
  const stepText = stepDraft ?? inputText(step)
  const [zoom, setZoom] = useState(1)
  const [window, setWindow] = useState<Interval>(whole)
  const [expanded, setExpanded] = useState(false)
  const [jumpText, setJumpText] = useState('0')
  const [range, setRange] = useState<Interval>(whole)
  const [repeat, setRepeat] = useState(false)
  const [startText, setStartText] = useState('0')
  const [endText, setEndText] = useState(() => inputText(duration))
  const [error, setError] = useState('')
  const detailsId = useId()
  const current = useRef(time)
  const notify = useRef(onTime)
  const source = useRef<{simulation: Simulation; inputUnit: typeof inputUnit}>(undefined)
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
  const stop = useCallback(() => setClock(null), [])
  const pause = useCallback(() => {
    stop()
    if (clock) publish(samplePlayback(clock.modelStart, performance.now() - clock.realStart,
      clock.speed, clock.direction, clock.bounds, clock.repeating).time)
  }, [clock, stop, publish])
  const seek = useCallback((value: TimeInput) => {
    stop()
    const target = clampTime(q(value), whole)
    publish(target)
    setJumpText(inputText(target))
    setError('')
  }, [publish, stop, whole, inputText])
  const moveStep = useCallback((dir: Direction, bounds = whole) => {
    const origin = clampTime(current.current, bounds)
    seek(clampTime(origin.add(step.mul(dir)), bounds))
  }, [seek, step, whole])
  useImperativeHandle(ref, () => ({seek, stepBy:moveStep}), [seek, moveStep])

  useLayoutEffect(() => {
    // Moving the keyed transport can reconnect effects without changing its simulation.
    if (source.current?.simulation === simulation && source.current.inputUnit === inputUnit) return
    source.current = {simulation, inputUnit}
    stop()
    updateWindow(whole, 1)
    setRange(whole)
    setStepDraft(undefined)
    setStartText('0')
    setEndText(inputText(duration))
    setJumpText('0')
    setError('')
    setRepeat(false)
    publish(zero)
  }, [simulation, duration, whole, stop, publish, updateWindow, inputText, inputUnit])
  useLayoutEffect(() => {
    if (!clock) return
    const tick = (stamp: number) => {
      const sample = samplePlayback(clock.modelStart, stamp - clock.realStart,
        clock.speed, clock.direction, clock.bounds, clock.repeating)
      publish(sample.time, !sample.finished)
      if (sample.finished) stop()
      else handle = requestAnimationFrame(tick)
    }
    let handle = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(handle)
  }, [clock, publish, stop])
  useEffect(() => {
    function onVisibility() { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [pause])
  const eventGroups = useMemo(() => {
    const grouped = new Map<string, EventGroup>()
    function add(time: Rational, label: string, origin?: string, moment?: ProofMoment) {
      const key = time.toString()
      const group: EventGroup = grouped.get(key) ?? {time, labels:[], origins:new Map<string,string>()}
      if (!group.labels.includes(label)) {
        group.labels.push(label)
        if (origin) group.origins?.set(label, origin)
      }
      if (moment) group.moment = moment
      grouped.set(key,group)
    }
    for (const event of events) {
      if (event.time.cmp(0) >= 0 && event.time.cmp(duration) <= 0) {
        add(event.time, eventLabel?.(event) ?? tr('Начало этапа', 'Start of stage'), stageOrigin?.(event))
      }
    }
    for (const moment of proofMoments) {
      const time = q(moment.minutes)
      if (time.cmp(0) >= 0) add(time, moment.caption, tr('По разбору', 'From the worked solution'), moment)
    }
    return [...grouped.values()].sort((a,b) => a.time.cmp(b.time))
  }, [events, duration, eventLabel, stageOrigin, proofMoments])
  const seekEvent = useCallback((group: EventGroup) => {
    if (group.moment && onMoment) {
      pause()
      onMoment(group.moment)
    } else seek(group.time)
  }, [pause, onMoment, seek])

  function start(dir: Direction, pace: Rational) {
    const bounds = repeat ? range : whole
    let startTime = current.current
    if (dir === 1 && (startTime.cmp(bounds.start) < 0 || startTime.cmp(bounds.end) >= 0)) startTime = bounds.start
    if (dir === -1 && (startTime.cmp(bounds.end) > 0 || startTime.cmp(bounds.start) <= 0)) startTime = bounds.end
    publish(startTime, true)
    setClock({modelStart:startTime, realStart:performance.now(), direction:dir, speed:pace, bounds, repeating:repeat})
  }
  function play(dir: Direction) {
    if (direction === dir) return pause()
    if (direction) pause()
    start(dir, speed)
    reportTelemetry('playback-started')
  }
  function changeSpeed(choice: string) {
    if (direction) pause()
    const selected = speedOptions.find(option => option.id === choice)
    setCustomSpeed(selected)
    if (direction) start(direction, selected?.pace ?? increment)
  }
  function changeZoom(value: number) {
    updateWindow(centeredWindow(current.current, duration, value), value)
  }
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
    const value = minutesFromTimeUnit(parseTime(text), inputUnit)
    if (value.cmp(0) < 0 || value.cmp(duration) > 0) throw new Error()
    return value
  }
  function setIntervalRepeat() {
    const start = getMinute(startText), end = getMinute(endText)
    if (start.cmp(end) >= 0) throw new Error()
    pause()
    setRange({start, end})
    setRepeat(true)
    if (current.current.cmp(start) < 0 || current.current.cmp(end) > 0) seek(start)
  }
  const prior = expanded && eventGroups.filter(group => group.time.cmp(time) < 0).at(-1)
  const next = expanded && eventGroups.find(group => group.time.cmp(time) > 0)
  const sliderValue = Math.round(toSlider(time, window))

  const presentedTime = timeInUnit(time, timeUnit)
  const timeLabel = direction ? scale.live(presentedTime) : pausedReading(presentedTime)
  function openExactTime() {
    pause()
    setExpanded(true)
    setJumpText(inputText(current.current))
    requestAnimationFrame(() => document.getElementById(detailsId + '-jump')?.focus())
  }

  const ruler = <div className="mt-ruler-column">
        {repeat && <RepeatBand range={range} window={window} id={detailsId + '-repeat'} timeUnit={timeUnit}/>}
        <div className="mt-ruler">
        <RulerMarks window={window} groups={eventGroups} timeUnit={timeUnit} />
        <input type="range" aria-label={tr('Шкала времени', 'Timeline')} aria-describedby={repeat ? detailsId + '-repeat' : undefined} aria-valuetext={timeLabel + ' ' + unit} min="0" max={fractionSteps} step="1"
          style={{'--mt-progress': sliderValue / 100 + '%'} as CSSProperties}
          value={sliderValue} onKeyDown={keyboard} onChange={e => seek(fromSlider(Number(e.target.value), window))} />
      </div></div>

  return <section className="mt-transport" data-graph-time={graphTimeControl || undefined} aria-label={tr('Управление временем', 'Playback controls')}>
    <div className="mt-ruler-row">
      <div className="mt-readout" style={{'--mt-digits': scale.width} as CSSProperties}><span className="mt-caption"><Glyph name="clock" />{tr('Время', 'Time')}</span>
        <button type="button" className="mt-open-time" title={tr('Ввести точное время', 'Enter exact time')} aria-label={tr('Ввести точное время', 'Enter exact time')} onClick={openExactTime}>
          <output aria-live="off">{timeLabel} <small>{unit}</small></output>
        </button>
        {graphTimeControl && repeat && <small>{tr('Повтор', 'Loop')} {exact(timeInUnit(range.start, timeUnit))}–{sceneTimeReading(range.end, timeUnit)}</small>}
      </div>
      {!graphTimeControl && ruler}
    </div>
    <div className="mt-controls">
      <div className="mt-play-group" role="group" aria-label={tr('Пуск, пауза и шаг по времени', 'Play, pause, and step through time')}>
        <button type="button" className="mt-square" aria-label={tr('Шаг назад', 'Step back')} title={tr('Назад на {{0}}', 'Back by {{0}}', sceneTimeReading(step, timeUnit))} disabled={time.cmp(0) <= 0} onClick={() => moveStep(-1)}><Glyph name="back" /></button>
        <button type="button" className="mt-play" onClick={() => direction ? pause() : play(1)} aria-label={direction ? tr('Пауза', 'Pause') : tr('Воспроизвести', 'Play')}>
          <Glyph name={direction ? 'pause' : 'play'} /><span>{direction ? tr('Пауза', 'Pause') : tr('Пуск', 'Play')}</span>
        </button>
        <button type="button" className="mt-square" aria-label={tr('Шаг вперёд', 'Step forward')} title={tr('Вперёд на {{0}}', 'Forward by {{0}}', sceneTimeReading(step, timeUnit))} disabled={time.cmp(duration) >= 0} onClick={() => moveStep(1)}><Glyph name="next" /></button>
      </div>
      <button type="button" className="mt-reverse" aria-label={tr('Показать в обратном порядке', 'Play backward')} aria-pressed={direction === -1} title={tr('Показать в обратном порядке', 'Play backward')} onClick={() => play(-1)}><Glyph name="reverse" /><span>{tr('Назад', 'Reverse')}</span></button>
      <label className="mt-speed"><span>{tr('За 1 с показа', 'Per real second')}</span><select aria-label={paceLabel}
        value={customSpeed?.id ?? ''} onChange={e => changeSpeed(e.target.value)}>
        <optgroup label={tr('Автоматически', 'Automatic')}><option value="">{pausedReading(timeInUnit(increment, timeUnit))} {unit}</option></optgroup>
        <optgroup label={tr('Задать темп', 'Set speed')}>{speedOptions.map(option => <option key={option.id} value={option.id}>{pausedReading(timeInUnit(option.pace, timeUnit))} {unit}</option>)}</optgroup>
      </select></label>
      <button type="button" className="mt-settings" aria-label={tr('Настройки времени', 'Time settings')} title={tr('Настройки времени', 'Time settings')} aria-controls={detailsId} aria-expanded={expanded}
        onClick={() => { if (!expanded) setJumpText(inputText(current.current)); setExpanded(!expanded) }}>
        <Glyph name="adjust" /><span>{tr('Настройки', 'Settings')}</span></button>
    </div>
    <EventPicker groups={eventGroups} window={window} time={time} direction={direction} duration={duration} select={seekEvent} choice={eventChoice} timeUnit={timeUnit}/>
    {expanded && <div className="mt-details" id={detailsId}>
      {graphTimeControl && <div className="mt-lesson-ruler"><strong>{tr('Шкала урока ·', 'Lesson timeline ·')} {exact(timeInUnit(window.start, timeUnit))}–{sceneTimeReading(window.end, timeUnit)}</strong>{ruler}</div>}
      <div className="mt-inputs">
        <form onSubmit={e => applyInput(e, () => seek(getMinute(jumpText)), tr('Введите время от 0 до {{0}}. Можно использовать дробь.', 'Enter a time from 0 to {{0}}. You can use a fraction.', sceneTimeReading(duration, inputUnit)))}>
          <label>{tr('Точное время, {{0}}', 'Exact time, {{0}}', inputUnitLabel)}<input id={detailsId + '-jump'} type="text" value={jumpText} onChange={e => setJumpText(e.target.value)} /></label><button>{tr('Перейти', 'Go')}</button>
        </form>
        <form onSubmit={e => applyInput(e, () => { const value = minutesFromTimeUnit(parseTime(stepText), inputUnit); if (value.cmp(0) <= 0) throw new Error(); setCustomStep(value); setStepDraft(undefined) }, tr('Введите шаг больше нуля.', 'Enter a step greater than zero.'))}>
          <label>{tr('Шаг, {{0}}', 'Step, {{0}}', inputUnitLabel)}<input type="text" value={stepText} onChange={e => setStepDraft(e.target.value)} /></label><button>{tr('Задать шаг', 'Set step')}</button>
          {customStep && <button type="button" onClick={() => {setCustomStep(undefined); setStepDraft(undefined)}}>{tr('Шаг автоматически', 'Automatic step')}</button>}
        </form>
        <label className="mt-zoom">{graphTimeControl ? tr('Масштаб шкалы урока', 'Lesson timeline zoom') : tr('Масштаб', 'Zoom')}<select value={zoom} onChange={e => changeZoom(Number(e.target.value))}>
          {[1, 2, 4, 8, 16].map(z => <option value={z} key={z}>{z === 1 ? tr('Вся шкала', 'Full timeline') : '×' + z}</option>)}</select></label>
      </div>
      <form onSubmit={e => applyInput(e, setIntervalRepeat, tr('Начало повтора должно быть раньше конца, оба момента — в пределах шкалы.', 'The loop must start before it ends. Both times must be within the timeline.'))}>
        <fieldset className="mt-loop"><legend>{tr('Повтор участка шкалы', 'Loop section of the timeline')}</legend>
          <div className="mt-loop-controls">
            <div><label>{tr('Начало, {{0}}', 'Start, {{0}}', inputUnitLabel)}<input value={startText} onChange={e => setStartText(e.target.value)} /></label>
              <button type="button" aria-label={tr('Взять текущее время для начала', 'Use current time as the start')} onClick={() => setStartText(inputText(current.current))}>{tr('Сейчас', 'Now')}</button></div>
            <div><label>{tr('Конец, {{0}}', 'End, {{0}}', inputUnitLabel)}<input value={endText} onChange={e => setEndText(e.target.value)} /></label>
              <button type="button" aria-label={tr('Взять текущее время для конца', 'Use current time as the end')} onClick={() => setEndText(inputText(current.current))}>{tr('Сейчас', 'Now')}</button></div>
            <button>{repeat ? tr('Обновить интервал', 'Update interval') : tr('Повторять интервал', 'Loop interval')}</button>
            {repeat && <button type="button" onClick={() => {pause(); setRepeat(false)}}>{tr('Выключить повтор', 'Turn off loop')}</button>}
          </div>
          <p className="mt-repeat-info">{repeat ? repeatLabel(range, timeUnit) + ' · ' + tr('Длительность {{0}}', 'Duration {{0}}', sceneTimeReading(range.end.sub(range.start), timeUnit)) : tr('Повтор выключен', 'Loop is off')}</p>
        </fieldset>
      </form>
      {eventGroups.length > 0 && <div className="mt-events"><span>{tr('События', 'Events')}</span>
        <button type="button" disabled={!prior} onClick={() => prior && seekEvent(prior)}>{tr('Предыдущее событие', 'Previous event')}</button>
        <button type="button" disabled={!next} onClick={() => next && seekEvent(next)}>{tr('Следующее событие', 'Next event')}</button>
      </div>}
      {error && <p className="mt-error" role="alert">{error}</p>}
    </div>}
  </section>
})
