import { q, type Rational } from '../domain/rational';
import type { SceneEvent } from '../domain/simulation';

import { environments, type Environment, workRuns, type WorkRun } from '../domain/model';

export interface NotebookStage {
  actorId: string;
  stageId: string;
  label: string;
}

export const observationMetrics = ['position','distance','leftEnd','stock','rate'] as const;
export interface NotebookObservation {
  view: 'graph' | 'table';
  metric: typeof observationMetrics[number];
  environment: Environment;
  actorId?: string;
  actorName?: string;
  time: string;
  value: string;
  unit: string;
  basis: 'absolute' | 'relative' | 'trial';
  referenceActorId?: string;
  workRun?: WorkRun;
}

interface StepBase {
  observation?: NotebookObservation;
  id: string;
  text: string;
  at?: string;
  workRun?: WorkRun;
  stage?: NotebookStage;
}

export interface Axis {
  label: string;
  unit: string;
}

export interface TableColumn extends Axis {
  id: string;
}

export interface TableRow {
  id: string;
  cells: string[];
}

export interface NotebookTable {
  caption: string;
  columns: TableColumn[];
  rows: TableRow[];
}

export interface GraphPoint {
  id: string;
  x: string;
  y: string;
}

export type PredictionQuantity =
  | { kind: 'position' | 'distance' | 'leftEnd'; actorId: string }
  | { kind: 'stock' };

export interface PredictionBounds {
  xMax: string;
  yMin: string;
  yMax: string;
}

export interface GraphPrediction {
  timeUnit?: 'd';
  quantity: PredictionQuantity;
  bounds: PredictionBounds;
}

export interface NotebookGraph {
  caption: string;
  xAxis: Axis;
  yAxis: Axis;
  points: GraphPoint[];
  connect: boolean;
  prediction?: GraphPrediction;
}

export type NotebookStep = StepBase & (
  | { kind?: 'text' }
  | { kind: 'formula'; formula: string }
  | { kind: 'table'; table: NotebookTable }
  | { kind: 'graph'; graph: NotebookGraph }
);

export type NotebookKind = NonNullable<NotebookStep['kind']>;

export function notebookId(): string {
  return globalThis.crypto.getRandomValues(new Uint32Array(4)).join('-');
}

export function newStep(kind: NotebookKind): NotebookStep {
  const base: StepBase = { id: notebookId(), text: '' };
  switch (kind) {
    case 'text': return { ...base, kind };
    case 'formula': return { ...base, kind, formula: '' };
    case 'table': return {
      ...base,
      kind,
      table: {
        caption: '',
        columns: Array.from({ length: 2 }, () => ({ id: notebookId(), label: '', unit: '' })),
        rows: [{ id: notebookId(), cells: ['', ''] }],
      },
    };
    case 'graph': return {
      ...base,
      kind,
      graph: {
        caption: '',
        xAxis: { label: '', unit: '' },
        yAxis: { label: '', unit: '' },
        points: [{ id: notebookId(), x: '', y: '' }],
        connect: true,
      },
    };
  }
}

export function parseCoordinate(text: string): Rational | undefined {
  try {
    return q(text);
  } catch {
    return undefined;
  }
}

export function validPredictionBounds(bounds: PredictionBounds): boolean {
  const time = parseCoordinate(bounds.xMax), low = parseCoordinate(bounds.yMin), high = parseCoordinate(bounds.yMax);
  return !!time && !!low && !!high && time.cmp(0) > 0 && low.cmp(high) < 0;
}

export function isPrivatePrediction(note: NotebookStep) {
  return note.kind === 'graph' && note.graph.prediction !== undefined;
}

export function parseBookmarkTime(text: string, end?: string): Rational | undefined {
  const time = parseCoordinate(text);
  return time && time.cmp(0) >= 0 && (end === undefined || time.cmp(end) <= 0) ? time : undefined;
}

export function checkStageBookmark(step: NotebookStep, events: readonly SceneEvent[] | undefined) {
  if (!step.stage || step.at === undefined || events === undefined) return undefined;
  const event = events.find(({ actorId, stageId }) => actorId === step.stage?.actorId && stageId === step.stage.stageId);
  if (!event) return { status: 'missing' } as const;
  return { status: event.time.cmp(step.at) === 0 ? 'current' : 'moved', event } as const;
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid notebook record');
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Invalid notebook text');
  return value;
}

function key(value: unknown): string {
  const id = text(value);
  if (!id) throw new Error('Missing notebook ID');
  return id;
}

function itemList<T extends { id: string }>(value: unknown, read: (item: Record<string, unknown>) => T): T[] {
  if (!Array.isArray(value)) throw new Error('Invalid notebook items');
  const items = Array.from(value, (item) => read(record(item)));
  if (new Set(items.map(({ id }) => id)).size !== items.length) throw new Error('Duplicate notebook ID');
  return items;
}

function axis(value: Record<string, unknown>): Axis {
  return { label: text(value.label), unit: text(value.unit) };
}

function decodeTable(input: unknown): NotebookTable {
  const table = record(input);
  const columns = itemList(table.columns, (col) => ({ id: key(col.id), ...axis(col) }));
  if (!columns.length) throw new Error('Missing table columns');
  const rows = itemList(table.rows, (row) => {
    if (!Array.isArray(row.cells) || row.cells.length !== columns.length) throw new Error('Invalid table row width');
    return { id: key(row.id), cells: Array.from(row.cells, text) };
  });
  return { caption: text(table.caption), columns, rows };
}

function decodePrediction(input: unknown): GraphPrediction {
  const value = record(input);
  const source = record(value.quantity);
  const kind = source.kind;
  if (kind !== 'stock' && kind !== 'position' && kind !== 'distance' && kind !== 'leftEnd') throw new Error('Invalid prediction quantity');
  const area = record(value.bounds);
  const bounds = {xMax:text(area.xMax), yMin:text(area.yMin), yMax:text(area.yMax)};
  if (value.timeUnit !== undefined && value.timeUnit !== 'd') throw new Error('Invalid prediction time unit');
  if (!validPredictionBounds(bounds)) throw new Error('Invalid prediction bounds');
  return {quantity:kind === 'stock' ? {kind} : {kind, actorId:key(source.actorId)}, bounds,
    ...(value.timeUnit === 'd' && {timeUnit:'d'})};
}

function decodeGraph(input: unknown): NotebookGraph {
  const graph = record(input);
  if (typeof graph.connect !== 'boolean') throw new Error('Invalid graph line setting');
  return {
    caption: text(graph.caption),
    xAxis: axis(record(graph.xAxis)),
    yAxis: axis(record(graph.yAxis)),
    points: itemList(graph.points, (point) => ({ id: key(point.id), x: text(point.x), y: text(point.y) })),
    connect: graph.connect,
    ...(graph.prediction !== undefined && {prediction:decodePrediction(graph.prediction)}),
  };
}

function decodeObservation(input: unknown): NotebookObservation {
  const value = record(input);
  const { view, basis } = value;
  const metric = observationMetrics.find(item => item === value.metric);
  const environment = environments.find(item => item === value.environment);
  if (!metric || !environment || (view !== 'graph' && view !== 'table') ||
      (basis !== 'absolute' && basis !== 'relative' && basis !== 'trial')) throw new Error('Invalid observation selection');
  const time = parseBookmarkTime(text(value.time));
  const reading = parseCoordinate(text(value.value));
  if (!time || !reading) throw new Error('Invalid observation reading');
  const result: NotebookObservation = {view, metric, environment, basis, time:time.toString(), value:reading.toString(), unit:text(value.unit)};
  if (metric !== 'stock') {
    result.actorId = key(value.actorId);
    result.actorName = text(value.actorName);
  }
  if (basis === 'relative') result.referenceActorId = key(value.referenceActorId);
  if (value.workRun !== undefined) {
    const run = workRuns.find(item => item === value.workRun);
    if (!run) throw new Error('Invalid observation experiment');
    result.workRun = run;
  }
  return result;
}

function decodeStep(step: Record<string, unknown>): NotebookStep {
  const base: StepBase = { id: key(step.id), text: text(step.text) };
  if (step.observation !== undefined) base.observation = decodeObservation(step.observation);
  if (step.at !== undefined) {
    const at = text(step.at);
    if (!parseBookmarkTime(at)) throw new Error('Invalid notebook time');
    base.at = at;
  }
  if (step.workRun !== undefined) {
    if (base.at === undefined || !workRuns.some(run => run === step.workRun)) throw new Error('Invalid experiment bookmark');
    base.workRun = step.workRun as WorkRun;
  }
  if (step.stage !== undefined) {
    if (base.at === undefined) throw new Error('Missing stage bookmark time');
    const stage = record(step.stage);
    base.stage = { actorId: key(stage.actorId), stageId: key(stage.stageId), label: text(stage.label) };
  }

  switch (step.kind) {
    case undefined: return base;
    case 'text': return { ...base, kind: step.kind };
    case 'formula': return { ...base, kind: step.kind, formula: text(step.formula) };
    case 'table': return { ...base, kind: step.kind, table: decodeTable(step.table) };
    case 'graph': return { ...base, kind: step.kind, graph: decodeGraph(step.graph) };
    default: throw new Error('Unknown notebook step kind');
  }
}

export function decodeNotebook(input: unknown): NotebookStep[] {
  return itemList(input, decodeStep);
}
