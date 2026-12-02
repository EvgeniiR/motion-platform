import type { LessonDocument } from '../library/storage';
import { q } from '../domain/rational';

export type VariantValues = Record<string, string>;

export interface StoredVariant {
  values: VariantValues;
  source: 'generated' | 'teacher';
}

export interface VariantSettings {
  count: number;
  perPage: 2 | 4;
  drawing: boolean;
  nameLine: boolean;
  repeat: boolean;
  print: 'cards' | 'answers' | 'both';
  decimals: boolean;
  instruction?: string;
}

export interface ClassVariantSet extends VariantSettings {
  basis: string;
  variants: StoredVariant[];
  excluded: VariantValues[];
}

export const variantCount = { min: 2, max: 40, default: 4 } as const;

export const variantStorageLimits = {
  values: 64,
  keyLength: 1024,
  valueLength: 64,
  rowBytes: 2048,
  excluded: 200,
  basisLength: 256 * 1024,
  instructionLength: 8192,
} as const;

export const defaultVariantSettings: Readonly<VariantSettings> = {
  count: variantCount.default,
  perPage: 2,
  drawing: true,
  nameLine: true,
  repeat: false,
  print: 'cards',
  decimals: false,
};

type BasisSource = Pick<LessonDocument, 'lesson' | 'statement' | 'statementOverride'>;

export type VariantBasisMode = 'authored' | 'scene';

const basisPrefixes: Record<VariantBasisMode, string> = {
  authored: 'motion-variants-v1:',
  scene: 'motion-variants-scene-v1:',
};

export function isSceneVariantBasis(basis: string): boolean {
  return basis.startsWith(basisPrefixes.scene);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Preserve the full authored identity so an old set can never match a different question by hash collision. */
export function variantBasis(
  { lesson, statement, statementOverride }: BasisSource,
  mode: VariantBasisMode = 'authored',
): string {
  const { scene, parameters, question, eventFacts, observations, relations, workComparison } = lesson;
  const { environment, unit, period, extent, current, initialStock } = scene;
  const basis = {
    question, eventFacts, observations, relations, workComparison,
    scene: {
      environment, unit, period, extent, current, initialStock, finiteWork:scene.finiteWork, independentStocks:scene.independentStocks, repeatRoute:scene.repeatRoute,
      actors: scene.actors.map(({ id, name, glyph, initial, length, stages, current, trialId }) => ({ id, name, glyph, initial, length, stages: stages.map(({artwork: _art, ...stage}) => stage), current, trialId })),
      landmarks: scene.landmarks.map(({ id, label, at, role }) => ({ id, label, at, role })),
    },
    parameters: parameters.map(({ id, label, unit, given, role, domain, value }) => ({
      id, label, unit, given, role, domain, value: given ? value : undefined,
    })),
    statement: statement?.nodes.map(({ id: _nodeId, ...node }) => node),
    statementOverride,
  };
  return basisPrefixes[mode] + JSON.stringify(basis, (_key: string, value: unknown) => {
    if (!isRecord(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
}

export function variantValuesKey(values: Readonly<VariantValues>): string {
  return JSON.stringify(Object.keys(values).sort().map(key => [key, values[key]]));
}

function canonicalNumber(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > variantStorageLimits.valueLength
    || !/^-?(?:0|[1-9]\d*)(?:\/[1-9]\d*)?$/.test(value)) return false;
  return q(value).toString() === value;
}

export function fitsVariantValues(values: unknown): values is VariantValues {
  if (!isRecord(values)) return false;
  const keys = Object.keys(values);
  return keys.length > 0 && keys.length <= variantStorageLimits.values
    && keys.every(key => key.trim() && key.length <= variantStorageLimits.keyLength && canonicalNumber(values[key]))
    && new TextEncoder().encode(JSON.stringify(values)).length <= variantStorageLimits.rowBytes;
}

function fitsCount(count: unknown): count is number {
  return typeof count === 'number' && Number.isInteger(count) && count >= variantCount.min && count <= variantCount.max;
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function invalid(): never {
  throw new Error('Invalid class variants');
}

export function variantSettings({ count, perPage, drawing, nameLine, repeat, print, decimals, instruction }: VariantSettings): VariantSettings {
  return { count, perPage, drawing, nameLine, repeat, print, decimals, ...(instruction && { instruction }) };
}

function decodeSettings(value: Record<string, unknown>): VariantSettings {
  const { count, perPage, drawing, nameLine, repeat, print, decimals, instruction } = value;
  if (!fitsCount(count) || (perPage !== 2 && perPage !== 4)
    || typeof drawing !== 'boolean' || typeof nameLine !== 'boolean'
    || typeof repeat !== 'boolean' || typeof decimals !== 'boolean'
    || (print !== 'cards' && print !== 'answers' && print !== 'both')) return invalid();
  if (instruction !== undefined && (typeof instruction !== 'string' || instruction.length > variantStorageLimits.instructionLength)) return invalid();
  return variantSettings({ count, perPage, drawing, nameLine, repeat, print, decimals, instruction });
}

/** Read the complete private collection before exposing any of it to document callers. */
export function decodeClassVariantSet(input: unknown): ClassVariantSet {
  if (!isRecord(input)) return invalid();
  const keys = [...Object.keys(defaultVariantSettings), 'basis', 'variants', 'excluded'];
  if (Object.hasOwn(input, 'instruction')) keys.push('instruction');
  if (!exactKeys(input, keys)) return invalid();
  const settings = decodeSettings(input);
  const { basis, variants, excluded } = input;
  if (typeof basis !== 'string' || !basis.trim() || basis.length > variantStorageLimits.basisLength
    || !Array.isArray(variants) || variants.length > settings.count || Object.keys(variants).length !== variants.length
    || !Array.isArray(excluded) || excluded.length > variantStorageLimits.excluded
    || Object.keys(excluded).length !== excluded.length) return invalid();

  const seen = new Set<string>();
  function decodeValues(value: unknown): VariantValues {
    if (!fitsVariantValues(value)) return invalid();
    const key = variantValuesKey(value);
    if (seen.has(key)) return invalid();
    seen.add(key);
    return { ...value };
  }

  return {
    ...settings,
    basis,
    variants: Array.from(variants, (row: unknown): StoredVariant => {
      if (!isRecord(row) || !exactKeys(row, ['values', 'source'])
        || (row.source !== 'generated' && row.source !== 'teacher')) return invalid();
      return { values: decodeValues(row.values), source: row.source };
    }),
    excluded: Array.from(excluded, decodeValues),
  };
}

function storedRow({ values, source }: StoredVariant): StoredVariant {
  return { values: { ...values }, source };
}

export function newVariantSet(basis: string, settings: VariantSettings, rows: readonly StoredVariant[] = []): ClassVariantSet {
  return decodeClassVariantSet({
    ...variantSettings(settings),
    count: Math.max(settings.count, rows.length),
    basis,
    variants: rows.map(storedRow),
    excluded: [],
  });
}

export function withVariantSettings(
  set: ClassVariantSet,
  settings: Partial<Omit<VariantSettings, 'count'>>,
): ClassVariantSet {
  const next = { ...set, ...settings };
  if (!next.instruction) delete next.instruction;
  return next;
}

export function excludedVariantValues(set: ClassVariantSet): VariantValues[] {
  return [...set.variants.map(row => row.values), ...set.excluded];
}

export function hasVariantRoom(set: Pick<ClassVariantSet, 'variants'>): boolean {
  return set.variants.length < variantCount.max;
}

export function variantShortfall(set: Pick<ClassVariantSet, 'count' | 'variants'>): number {
  return set.count - set.variants.length;
}

/** Repeated cards retain the number of the original row in the answer key. */
export function cardPlan(set: Pick<ClassVariantSet, 'count' | 'repeat' | 'variants'>): number[] {
  const unique = set.variants.length;
  if (unique === 0) return [];
  return Array.from({ length: set.repeat ? set.count : unique }, (_, card) => card % unique);
}

function remember(excluded: readonly VariantValues[], values: VariantValues): VariantValues[] {
  return [...excluded, values].slice(-variantStorageLimits.excluded);
}

export function removeVariant(set: ClassVariantSet, index: number): ClassVariantSet {
  const removed = set.variants[index];
  if (!removed) return set;
  const count = variantShortfall(set) === 0 ? Math.max(variantCount.min, set.count - 1) : set.count;
  return {
    ...set,
    count,
    variants: set.variants.filter((_row, at) => at !== index),
    excluded: remember(set.excluded, removed.values),
  };
}

/** Release a remembered row back to the generator's search pool. */
export function restoreExcludedVariant(set: ClassVariantSet, index: number): ClassVariantSet {
  if (!set.excluded[index]) return set;
  return { ...set, excluded: set.excluded.filter((_row, at) => at !== index) };
}

function canInsert(set: ClassVariantSet, row: StoredVariant, at?: number): boolean {
  if (!fitsVariantValues(row.values)) return false;
  const key = variantValuesKey(row.values);
  return !set.variants.some((existing, index) => index !== at && variantValuesKey(existing.values) === key)
    && (row.source === 'teacher' || !set.excluded.some(values => variantValuesKey(values) === key));
}

function restoreExplicitChoice(set: ClassVariantSet, row: StoredVariant): VariantValues[] {
  if (row.source !== 'teacher') return set.excluded;
  const key = variantValuesKey(row.values);
  return set.excluded.filter(values => variantValuesKey(values) !== key);
}

/** Lowering the count trims the tail. A later search may find those numbers again. */
export function withVariantCount(set: ClassVariantSet, count: number, added: readonly StoredVariant[] = []): ClassVariantSet {
  if (!Number.isInteger(count)) return set;
  const requested = Math.min(variantCount.max, Math.max(variantCount.min, count));
  let next = { ...set, count: requested, variants: set.variants.slice(0, requested) };
  for (const row of added) {
    if (variantShortfall(next) === 0) break;
    if (canInsert(next, row)) {
      next = {
        ...next,
        variants: [...next.variants, storedRow(row)],
        excluded: restoreExplicitChoice(next, row),
      };
    }
  }
  return next;
}

export function withTeacherVariant(set: ClassVariantSet, values: VariantValues): ClassVariantSet {
  const row: StoredVariant = { values, source: 'teacher' };
  if (!hasVariantRoom(set) || !canInsert(set, row)) return set;
  return {
    ...set,
    count: Math.max(set.count, set.variants.length + 1),
    variants: [...set.variants, storedRow(row)],
    excluded: restoreExplicitChoice(set, row),
  };
}

export function replaceVariant(set: ClassVariantSet, index: number, row: StoredVariant): ClassVariantSet {
  const removed = set.variants[index];
  if (!removed || variantValuesKey(removed.values) === variantValuesKey(row.values) || !canInsert(set, row, index)) return set;
  return {
    ...set,
    variants: set.variants.map((existing, at) => at === index ? storedRow(row) : existing),
    excluded: remember(restoreExplicitChoice(set, row), removed.values),
  };
}
