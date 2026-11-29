import {
  containsParameterValue, parameterDomain, vesselStyle,
  type EventFact, type Lesson, type Observation, type Parameter, type Question, type Scalar, type Scene, type Trigger, type WorkComparison,
} from '../domain/model';
import type { LinkedStatement } from '../content/statementNodes';
import { q } from '../domain/rational';
import { isPrivatePrediction } from '../notebook/model';
import { compileScene } from '../domain/simulation';
import { decodeLessonContent, decodeLessonDocument, requiredLessonDocumentVersion, serializeLessonDocument, type LessonDocument, type NotebookStep } from '../library/storage';

const format = 'motion-task-snapshot';
const publicLessonId = 'shared-task';
const documentVersions = { 1: 2, 2: 3, 3: 4, 4: 5 } as const;

interface TaskSnapshotContent {
  format: typeof format;
  lesson: Lesson;
  notes?: NotebookStep[];
}

export type TaskSnapshot = TaskSnapshotContent & (
  | { version: 1; statementOverride?: string; statement?: never }
  | { version: 2; statement: LinkedStatement; statementOverride?: never }
  | { version: 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10; statementOverride?: string; statement?: never }
  | { version: 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10; statement: LinkedStatement; statementOverride?: never }
);

export interface TaskSnapshotOptions {
  includeNotes?: boolean;
  publicIllustrations?: Readonly<Record<string, string>>;
}

export class PublicIllustrationError extends Error {
  constructor(readonly parameterId: string, readonly issue: 'missing' | 'invalid' | 'outside') {
    super(`Public illustration ${issue}`);
    this.name = 'PublicIllustrationError';
  }
}

function isObject(input: unknown): input is Record<string, unknown> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return false;
  const prototype: unknown = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

function scalar(input: Scalar): Scalar {
  if (typeof input === 'string') return input;
  if ('param' in input) return { param: input.param };
  return { op: input.op, left: scalar(input.left), right: scalar(input.right) };
}

function trigger(input: Trigger): Trigger {
  switch (input.kind) {
    case 'afterPrevious':
    case 'time': return { kind: input.kind, minutes: scalar(input.minutes) };
    case 'reaches': return { kind: input.kind, actorId: input.actorId, markId: input.markId };
    case 'distance': return { kind: input.kind, actorId: input.actorId, distance: scalar(input.distance) };
  }
}

function question(input: Question): Question {
  switch (input.kind) {
    case 'averageSpeed': return {
      kind: input.kind, actorId: input.actorId, fromMinutes: scalar(input.fromMinutes),
      ...('toMinutes' in input ? {toMinutes:scalar(input.toMinutes)} : {toStageId:input.toStageId}),
    };
    case 'speedProfile': return {kind:input.kind, actorId:input.actorId};
    case 'graphSpeed': return {kind:input.kind, actorId:input.actorId, stageId:input.stageId};
    case 'trainPassage': return {
      kind: input.kind, actorId: input.actorId, entryMarkId: input.entryMarkId, exitMarkId: input.exitMarkId,
    };
    case 'parameter': return { kind: input.kind, paramId: input.paramId };
    case 'custom': return { kind: input.kind, text: input.text };
    case 'catch': return { kind: input.kind, firstId: input.firstId, secondId: input.secondId, afterStageId: input.afterStageId,
      ...(input.answerQuantity === undefined ? {} : {answerQuantity:input.answerQuantity}) };
    case 'stockTarget': return { kind: input.kind, target: scalar(input.target),
      ...(input.answerUnit !== undefined && { answerUnit: input.answerUnit }) };
    case 'arrival': return { kind: input.kind, ...(input.answerQuantity && {answerQuantity:input.answerQuantity}), actorId: input.actorId, markId: input.markId, afterMinutes: scalar(input.afterMinutes),
      ...(input.ordinal === undefined ? {} : { ordinal: input.ordinal }),
    };
    case 'separation': return { kind: input.kind, firstId: input.firstId, secondId: input.secondId, minutes: scalar(input.minutes) };
    case 'distance':
    case 'position': return { kind: input.kind, actorId: input.actorId, minutes: scalar(input.minutes) };
    case 'firstCoincidence': return { kind: input.kind, firstId: input.firstId, secondId: input.secondId, afterMinutes: scalar(input.afterMinutes),
      ...(input.ordinal === undefined ? {} : { ordinal: input.ordinal }),
      ...(input.separation === undefined ? {} : { separation: scalar(input.separation) }),
    };
  }
}

function eventFact(fact: EventFact): EventFact {
  return fact.kind === 'elapsed'
    ? { id: fact.id, kind: fact.kind, fromStageId: fact.fromStageId, toStageId: fact.toStageId, minutes: scalar(fact.minutes) }
    : { id: fact.id, kind: fact.kind, stageId: fact.stageId, actorId: fact.actorId, distance: scalar(fact.distance) };
}

function observation({ id, quantity, minutes, value }: Observation): Observation {
  return {
    id,
    minutes,
    value,
    quantity: quantity.kind === 'stock' ? { kind: quantity.kind } : { kind: quantity.kind, actorId: quantity.actorId },
  };
}

function workComparison({actorIds, questionRun, facts}: WorkComparison): WorkComparison {
  return {actorIds: [actorIds[0], actorIds[1]], questionRun, facts: facts.map(fact => {
    const {id, value, unit} = fact;
    return fact.kind === 'completion'
      ? {id, value, unit, kind: fact.kind, run: fact.run}
      : {id, value, unit, kind: fact.kind, longer: fact.longer};
  })};
}

function parameter({ id, label, value, unit, given, role, domain }: Parameter): Parameter {
  return {
    id, label, value, unit, given,
    ...(role === undefined ? {} : { role }),
    ...(domain === undefined ? {} : {
      domain: {
        ...(domain.integer && {integer:true as const}),
        ...(domain.min === undefined ? {} : { min: domain.min }),
        ...(domain.max === undefined ? {} : { max: domain.max }),
        ...(domain.minExclusive === undefined ? {} : { minExclusive: domain.minExclusive }),
        ...(domain.maxExclusive === undefined ? {} : { maxExclusive: domain.maxExclusive }),
      },
    }),
  };
}

function scene(input: Scene): Scene {
  return {
    environment: input.environment,
    ...(input.artwork === undefined ? {} : { artwork: input.artwork }),
    unit: input.unit,
    period: input.period,
    extent: scalar(input.extent),
    duration: input.duration,
    ...(input.finiteWork && {finiteWork:true as const}),
    ...(input.independentStocks && {independentStocks:true as const}),
    ...(input.current === undefined ? {} : { current: scalar(input.current) }),
    ...(input.initialStock === undefined ? {} : { initialStock: scalar(input.initialStock) }),
    ...(input.repeatRoute && {repeatRoute:{stopMarkId:input.repeatRoute.stopMarkId, returnMinutes:scalar(input.repeatRoute.returnMinutes)}}),
    landmarks: input.landmarks.map(({ id, label, at, role, appearance, artwork }) => ({
      id, label, at: scalar(at),
      ...(appearance === undefined ? {} : { appearance }),
      ...(artwork === undefined ? {} : { artwork }),
      ...(role === undefined ? {} : { role }),
    })),
    actors: input.actors.map(actor => {
      const { id, name, glyph, color, initial, length, stages } = actor;
      const vessel = vesselStyle(actor);
      if (!/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(color)) {
        throw new Error('Public scenes require hexadecimal actor colors');
      }
      return {
        id, name, glyph, color, initial: scalar(initial),
        ...(actor.artwork === undefined ? {} : { artwork: actor.artwork }),
        ...(vessel === undefined ? {} : { vessel }),
        ...(length === undefined ? {} : { length: scalar(length) }),
        ...(actor.trialId === undefined ? {} : { trialId: actor.trialId }),
        ...(actor.current === undefined ? {} : { current: scalar(actor.current) }),
        stages: stages.map(({ id, start, rate, docked, graph, artwork }) => ({
          id, start: trigger(start), rate: scalar(rate),
          ...(docked === undefined ? {} : { docked }),
          ...(artwork === undefined ? {} : { artwork }),
          ...(graph && { graph: { quantity:graph.quantity, from:graph.from, to:graph.to, endMinutes:graph.endMinutes,
            ...(graph.direction !== undefined && {direction:graph.direction}) } }),
        })),
      };
    }),
  };
}

/** The document notebook decoder already copies its explicit authored fields.
 * Public steps omit links into the author's playback, including stage times.
 */
function publicNote({ observation: _observation, at: _at, stage: _stage, workRun: _workRun, ...content }: NotebookStep): NotebookStep {
  return content;
}

function projectDocument(doc: LessonDocument): TaskSnapshot {
  const { lesson, statement, statementOverride } = doc;
  const notes = doc.notes.filter(note => !isPrivatePrediction(note)).map(publicNote);
  const required = requiredLessonDocumentVersion({ lesson, statement, notes });
  const routeArtwork = lesson.scene.landmarks.some(mark => mark.appearance !== undefined)
    || lesson.scene.actors.some(vesselStyle);
  const semanticVersion = required === 13 ? 10 as const : required === 12 ? 9 as const : required === 11 ? 8 as const : required === 9 ? 7 as const : required === 8 ? 6 as const : routeArtwork || required === 6 ? 5 as const : required === 5 ? 4 as const : required === 4 ? 3 as const : undefined;
  const statementContent = statement === undefined
    ? { version: semanticVersion ?? 1 as const, ...(statementOverride === undefined ? {} : { statementOverride }) }
    : { version: semanticVersion ?? 2 as const, statement };
  return {
    format,
    ...statementContent,
    lesson: {
      id: publicLessonId,
      title: lesson.title,
      parameters: lesson.parameters.map(parameter),
      scene: scene(lesson.scene),
      ...(lesson.workComparison && {workComparison: workComparison(lesson.workComparison)}),
      question: question(lesson.question),
      ...(lesson.eventFacts?.length ? { eventFacts: lesson.eventFacts.map(eventFact) } : {}),
      ...(lesson.observations === undefined ? {} : { observations: lesson.observations.map(observation) }),
      ...(lesson.relations === undefined ? {} : {
        relations: lesson.relations.map(({ id, left, right, unit, label }) => ({ id, left: scalar(left), right: scalar(right), unit, ...(label && {label}) })),
      }),
    },
    ...(notes.length ? { notes } : {}),
  };
}

function publicValue(param: Parameter, explicitValues: Readonly<Record<string, string>>): string {
  if (!Object.hasOwn(explicitValues, param.id)) throw new PublicIllustrationError(param.id, 'missing');
  const value = explicitValues[param.id];
  if (typeof value !== 'string') throw new PublicIllustrationError(param.id, 'invalid');
  if (!value.trim()) throw new PublicIllustrationError(param.id, 'missing');
  try { q(value); } catch { throw new PublicIllustrationError(param.id, 'invalid'); }
  return value;
}

function freezeProjection<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freezeProjection(child);
    Object.freeze(value);
  }
  return value;
}

function validateProjection(snapshot: TaskSnapshot): TaskSnapshot {
  for (const param of snapshot.lesson.parameters) {
    if (!param.given && !containsParameterValue(parameterDomain(param), q(param.value))) {
      throw new PublicIllustrationError(param.id, 'outside');
    }
  }
  compileScene(snapshot.lesson);
  return freezeProjection(snapshot);
}

export function createTaskSnapshot(doc: LessonDocument, options: TaskSnapshotOptions = {}): TaskSnapshot {
  const explicitValues = options.publicIllustrations ?? {};
  const parameters = doc.lesson.parameters.map((param) => (
    param.given === false ? { ...param, value: publicValue(param, explicitValues) } : param
  ));
  const clean = serializeLessonDocument({
    version: doc.version,
    statement: doc.statement,
    statementOverride: doc.statementOverride,
    lesson: { ...doc.lesson, parameters },
    notes: options.includeNotes === true ? doc.notes.filter(note => !isPrivatePrediction(note)) : [],
  });
  return validateProjection(projectDocument(clean));
}

/** Reject data that the public projection would discard, including private
 * fields nested in valid lesson records. Compare structure without relying
 * on property order or a private object's serialization hooks.
 */
function assertPublicShape(input: unknown, projected: unknown, path: string): void {
  if (Array.isArray(projected)) {
    if (!Array.isArray(input) || input.length !== projected.length || Object.keys(input).length !== projected.length) {
      throw new Error(`Invalid public snapshot field ${path}`);
    }
    projected.forEach((value, index) => assertPublicShape(input[index], value, `${path}[${index}]`));
    return;
  }
  if (isObject(projected)) {
    if (!isObject(input)) throw new Error(`Invalid public snapshot field ${path}`);
    for (const [name, value] of Object.entries(input)) {
      if (!Object.hasOwn(projected, name)) throw new Error(`Unexpected public snapshot field ${path}.${name}`);
      assertPublicShape(value, projected[name], `${path}.${name}`);
    }
    if (Object.keys(projected).length === Object.keys(input).length) return;
  } else if (input === projected) {
    return;
  }
  throw new Error(`Invalid public snapshot field ${path}`);
}

export function decodeTaskSnapshot(input: unknown): TaskSnapshot {
  if (!isObject(input) || input.format !== format || (input.version !== 1 && input.version !== 2 && input.version !== 3 && input.version !== 4 && input.version !== 5 && input.version !== 6 && input.version !== 7 && input.version !== 8 && input.version !== 9 && input.version !== 10)) {
    throw new Error('Unsupported public lesson format');
  }
  const content = {
    lesson: input.lesson,
    statementOverride: input.statementOverride,
    statement: input.statement,
    notes: input.notes === undefined ? [] : input.notes,
  };
  const doc = input.version === 6 || input.version === 5 || input.version === 7 || input.version === 8 || input.version === 9 || input.version === 10 ? decodeLessonContent(content)
    : decodeLessonDocument({ ...content, version: documentVersions[input.version] });
  const snapshot = projectDocument(doc);
  assertPublicShape(input, snapshot, 'snapshot');
  return validateProjection(snapshot);
}

export function openTaskCopy(snapshot: TaskSnapshot): LessonDocument {
  const { lesson, statement, statementOverride, notes = [] } = structuredClone(decodeTaskSnapshot(snapshot));
  return {
    version: requiredLessonDocumentVersion({ lesson, statement, notes }),
    lesson: { ...lesson, id: `copy-${globalThis.crypto.getRandomValues(new Uint32Array(4)).join('-')}` },
    notes,
    ...(statement === undefined ? {} : { statement }),
    ...(statementOverride === undefined ? {} : { statementOverride }),
  };
}
