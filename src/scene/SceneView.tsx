import { displayTrialName } from '../content/builtinLocale'
import { tr } from '../i18n/messages'
import { routeTrialGroups } from '../domain/routeTrials'
import type { StatedReadings } from './statedReadings';
import { seriesColor } from './seriesColor';
import { exact, sceneTimeReading, sceneTimeUnit } from '../timeline/labels';
import type { ProofMoment } from '../solver/evidence';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isAccumulation, isCyclic, type Environment, type Lesson } from '../domain/model';
import { isMeasuredTrain } from '../domain/train';
import type { Frame, Simulation } from '../domain/simulation';
import { displayUnit, resolveQuantity, sceneUnits, unitConversion } from '../domain/units';
import { velocitySceneUnits } from '../domain/velocityScene';
import { q } from '../domain/rational';
import { RoundReadings } from './RoundReadings';
import { participantCaption } from './participantCaption';
import { actorArtworkAt } from './actorArtworkAt';
import type { RingDeparture } from './projection';
import { CyclicPlate } from './CyclicPlate';
import { LandmarkEditor, type EditLandmarks } from './LandmarkEditor';
import { LinearPlate } from './LinearPlate';
import { workContributionReading, quantityReading } from '../timeline/readings';
import { StockPlate } from './StockPlate';
import './scene.css';
import { TankBalance, WaterSpeeds } from './WaterInstruments';

function environmentName(environment: Environment) {
  return {
    road:tr('Дорога', 'Road'), rail:tr('Железная дорога', 'Railway'), river:tr('Река', 'River'), lake:tr('Озеро', 'Lake'), ring:tr('Круговая трасса', 'Circular track'),
    clock:tr('Циферблат', 'Clock face'), work:tr('Мастерская', 'Workshop'), tank:tr('Резервуар', 'Tank'),
  }[environment];
}

interface SceneViewProps {
  lesson: Lesson;
  authoredLesson?: Lesson;
  simulation: Simulation;
  frame: Frame;
  playing?: boolean;
  schematic: boolean;
  projected?: boolean;
  alwaysShowWaterSpeeds?: boolean;
  landmarkEdit?: EditLandmarks;
  relative?: boolean;
  trialActorId?: string;
  departures?: RingDeparture[];
  givens?: StatedReadings;
  onSelectActor?: (id: string) => void;
  proofMoment?: ProofMoment;
}

export default function SceneView(props: SceneViewProps) {
  const {scene} = props.lesson
  const velocity = useMemo(() => velocitySceneUnits(scene), [scene])
  if (velocity) return <VelocityScale {...props} unit={velocity.speed}/>
  if (scene.actors.some(actor => actor.current !== undefined || actor.trialId !== undefined) && !props.landmarkEdit)
    return <RouteExperiments key={props.trialActorId} {...props}/>
  return <SceneDisplay {...props}/>
}

function VelocityScale({lesson, frame, simulation, givens, playing, unit, onSelectActor}: SceneViewProps & {unit:string}) {
  const caption = tr('Скорость', 'Velocity') + ', ' + displayUnit(unit)
  const measured = !givens
  const scale = useMemo(() => {
    let min = q(0), max = simulation.extent
    if (measured) for (const time of simulation.knots) {
      for (const {position} of simulation.stateAt(time).actors) {
        if (position.cmp(min) < 0) min = position
        if (position.cmp(max) > 0) max = position
      }
    }
    return {min,max}
  }, [simulation,measured])
  return <div className="mp-velocity-scene" data-testid="scene-view" aria-label={caption}>
    <h3>{caption}</h3>
    <ul>{lesson.scene.actors.map((actor,i) => {
      const speed = frame.actors[i].position
      const given = givens?.actor(actor.id,frame.time)
      const value = givens ? given?.position ?? '—' : quantityReading(speed,unit,playing ? undefined : exact)
      return <li key={actor.id}>
        {onSelectActor ? <button type="button" className="wb-text" onClick={() => onSelectActor(actor.id)}>{actor.name}</button> : <span>{actor.name}</span>}
        <strong>{value}</strong>
        {measured && <div className="mp-velocity-meter">
          <span>{exact(scale.min)}</span><meter min={0} max={1} value={speed.sub(scale.min).div(scale.max.sub(scale.min)).toNumber()}
            aria-label={actor.name} aria-valuetext={value} style={{color:seriesColor(actor.color)}}/><span>{exact(scale.max)}</span>
        </div>}
      </li>
    })}</ul>
  </div>
}

function RouteExperiments(props: SceneViewProps) {
  const {lesson, frame} = props
  const [choice, setChoice] = useState<string>()
  const runs = useMemo(() => routeTrialGroups(lesson.scene).map(actors => ({
    actors, label:actors[0].current !== undefined ? actors[0].name :
      actors[0].trialId ? displayTrialName(lesson, actors[0]) : actors.length > 1 ? tr('Общий опыт', 'Shared experiment') : actors[0].name,
  })), [lesson])
  const run = runs.find(run => run.actors[0].id === choice) ??
    runs.find(run => run.actors.some(actor => actor.id === props.trialActorId)) ?? runs[0]
  const actor = run.actors[0]
  const states = frame.actors.filter(state => run.actors.some(item => item.id === state.id))
  const localLesson = useMemo(() => ({...lesson, scene:{...lesson.scene,
    current:actor.current ?? lesson.scene.current, actors:run.actors}}), [lesson, actor, run])
  const localCurrent = states[0].current ?? frame.current
  const reading = props.givens ? props.givens.actor(actor.id, frame.time)?.current :
    localCurrent && quantityReading(localCurrent, sceneUnits(lesson.scene).rate)
  return <>
    <div className="mp-river-experiments" role="group" aria-label={lesson.scene.environment === 'river' ? tr('Отдельные опыты на реке', 'Separate river experiments') : tr('Отдельные заезды', 'Separate runs')}>
      {runs.map(item => <button className="wb-secondary" type="button" key={item.actors[0].id}
        aria-pressed={item === run} onClick={() => setChoice(item.actors[0].id)}>{item.label}</button>)}
      {lesson.scene.environment === 'river' && <span>{tr('Скорость течения со знаком ·', 'Signed current velocity in this trial ·')} {reading}</span>}
    </div>
    <SceneDisplay {...props} lesson={localLesson} frame={{...frame, current:localCurrent, actors:states}}/>
  </>
}

function SceneDisplay(props: SceneViewProps) {
  const { lesson, simulation, frame, schematic, onSelectActor } = props;
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const update = () => {
      const measured = node.getBoundingClientRect().width;
      if (measured > 0) setWidth(Math.max(150,Math.floor(measured)));
    };
    update();
    const size = new ResizeObserver(update);
    size.observe(node);
    return () => size.disconnect();
  }, []);
  const env = lesson.scene.environment;
  const timeUnit = useMemo(() => sceneTimeUnit(props.authoredLesson ?? lesson), [props.authoredLesson,lesson]);
  const { unit, rateUnit, rateScale } = useMemo(() => {
    const units = sceneUnits(lesson.scene);
    const useDisplayPeriod = (lesson.scene.environment === 'work' && timeUnit === 'd') ||
      (lesson.scene.environment === 'rail' && timeUnit === 's');
    const displayRate = useDisplayPeriod ? units.quantity + '/' + timeUnit : units.rate;
    const rateScale = useDisplayPeriod ? unitConversion(units.rate, displayRate) : undefined;
    return {unit:displayUnit(units.quantity), rateUnit:displayUnit(rateScale ? displayRate : units.rate), rateScale};
  }, [lesson.scene,timeUnit]);
  const cyclic = isCyclic(env);
  const stock = isAccumulation(env);
  // A projected route needs larger figures and axis labels while keeping their
  // measured positions on the same SVG coordinate system.
  const projectPlate = props.projected && !cyclic && !props.landmarkEdit && width > 760;
  const plateWidth = projectPlate ? Math.max(760, Math.round(width * .54)) : width;
  const Plate = cyclic ? CyclicPlate : stock ? StockPlate : LinearPlate;
  const displayActors = useMemo(() => lesson.scene.actors.map(actor => {
    const name = participantCaption(actor);
    return name === actor.name ? actor : {...actor, name};
  }), [lesson.scene.actors]);

  const showWaterSpeeds = frame.current && !props.relative &&
    lesson.scene.actors.some(actor => actorArtworkAt(actor, simulation.events, frame.time) !== 'airplane');
  const cue = !props.landmarkEdit && props.proofMoment && frame.time.cmp(props.proofMoment.minutes) === 0 ? props.proofMoment : undefined;
  const legend = cyclic ? null : <div className="mp-scene-legend" role="group" aria-label={tr('Участники · {{0}}', 'Participants · {{0}}', environmentName(env))}>
      {displayActors.map((actor,i) => {
        const state = frame.actors[i];
        const position = state.position;
        const formatPosition = lesson.scene.finiteWork ? workContributionReading : quantityReading;
        const value = props.playing ? '' : formatPosition(position,unit);
        const amount = env==='tank' ? (state.rate.cmp(0)===0 ? tr('кран закрыт', 'valve closed') : tr('кран открыт', 'valve open')) : value;
        const given = props.givens?.actor(actor.id,frame.time);
        const measuredTrain = isMeasuredTrain(env,actor);
        const length = !measuredTrain ? undefined : props.givens ? given?.length
          : quantityReading(resolveQuantity(actor.length,lesson.parameters,lesson.scene.unit),unit);
        const displayedRate = rateScale ? state.rate.mul(rateScale) : state.rate;
        const rate = props.givens
          ? given?.rateFromGraph ? tr('Скорость по графику', 'Velocity from graph') : [given?.trainRate ?? given?.commandedRate, props.givens.hasCurrent && given?.waterRate && tr('отн. воды', 'relative to water')].filter(Boolean).join(' ')
          : stock ? quantityReading(displayedRate,rateUnit)
            : [state.rate.cmp(0) < 0 ? '←' : state.rate.cmp(0) > 0 ? '→' : '', quantityReading(displayedRate.abs(),rateUnit)].filter(Boolean).join(' ');
        const reading = props.givens && env !== 'tank' ? given?.position : amount;
        const coordinate = reading && measuredTrain ? tr('Правый конец {{0}}', 'Right end {{0}}', reading) : reading;
        const label = [(!props.playing || env === 'tank') && coordinate,
          length && tr('Длина {{0}}', 'Length {{0}}', length), rate].filter(Boolean).join(' · ');
        const content = <>
          <span className={'mp-scene-marker mp-marker-'+i%3} style={{backgroundColor:seriesColor(actor.color)}} aria-hidden="true"/>
          <span className="mp-scene-name">{actor.name}</span>
          <span className="mp-scene-value" title={props.playing || props.givens ? undefined : formatPosition(position, unit, String)}>{label}</span>
        </>;
        const metadata = { 'data-actor-id':actor.id, 'data-position': state.position.toString(), 'data-distance':state.distance.toString(), 'data-rate':state.rate.toString() };
        return onSelectActor ? <button type="button" key={actor.id} {...metadata} aria-label={tr('Настройки · {{0}}', 'Settings for {{0}}', actor.name)} className="mp-scene-legend-item" onClick={() => onSelectActor(actor.id)}>{content}</button> : <span key={actor.id} {...metadata} className="mp-scene-legend-item">{content}</span>;
      })}
    </div>;
  return <div ref={root} className="mp-scene" data-testid="scene-view" data-environment={env} data-projected-plate={projectPlate || undefined} data-round={cyclic || undefined} data-wide-round={cyclic && width >= 556 || undefined} data-relative={props.relative || undefined} data-playing={props.playing || undefined} data-mode={schematic ? 'schematic' : 'illustrated'} data-stock={frame.stock?.toString()}>
    {cue && <div className="mp-proof-cue" role="status" data-proof-time={cue.minutes}>{cue.caption} · {sceneTimeReading(frame.time, timeUnit)}</div>}
    {!cyclic && !stock && props.landmarkEdit && lesson.scene.landmarks.length ?
      <LandmarkEditor {...props} actions={props.landmarkEdit} width={width} unit={unit}/> :
      <Plate {...props} proofMoment={cue} width={plateWidth} unit={unit} rateUnit={rateUnit}/>}
    {cyclic ? <RoundReadings {...props} unit={unit} rateUnit={rateUnit}/> : showWaterSpeeds ? <WaterSpeeds key={lesson.id} alwaysOpen={props.alwaysShowWaterSpeeds} givens={props.givens} actors={displayActors} frame={frame} unit={unit} rateUnit={rateUnit} playing={props.playing} onSelectActor={onSelectActor}>{legend}</WaterSpeeds> : legend}
    {props.relative && !!props.givens?.sourceQuantities.length && <details className="mp-source-quantities">
      <summary>{tr('Величины из условия', 'Quantities given in the problem')}</summary><ul>{props.givens.sourceQuantities.map((text,i) => <li key={i}>{text}</li>)}</ul>
    </details>}
    {frame.tankFlow && !lesson.scene.independentStocks && !props.givens && <TankBalance flow={frame.tankFlow} unit={rateUnit}/>}
  </div>;
}
