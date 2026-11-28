import { expect, it } from 'vitest';
import { q } from '../domain/rational';
import { checkStageBookmark, decodeNotebook, newStep, parseBookmarkTime, parseCoordinate, type NotebookStep } from './model';

it('creates editable data with a rectangular table and independent graph points', () => {
  const steps = [newStep('table'), newStep('graph'), newStep('formula'), newStep('text')];
  const persisted: unknown = JSON.parse(JSON.stringify(steps));
  expect(decodeNotebook(persisted)).toEqual(steps);
  expect(new Set(steps.map(({ id }) => id)).size).toBe(steps.length);
});

it('allows signed exact graph coordinates and keeps recorded stage times exact', () => {
  expect(parseCoordinate('-7/3')?.toString()).toBe('-7/3');
  expect(parseCoordinate('1,25')?.toString()).toBe('5/4');
  expect(parseCoordinate('1/')).toBeUndefined();
  expect(parseBookmarkTime('-1')).toBeUndefined();
  expect(parseBookmarkTime('0')?.toString()).toBe('0');

  const step: NotebookStep = { id: 'first', text: 'My notes', at: '1,5', stage: { actorId: 'rider', stageId: 'start', label: 'Start' } };
  const event = { id: 'start-event', actorId: 'rider', stageId: 'start', time: q('3/2') };
  expect(checkStageBookmark(step, [event])).toMatchObject({ status: 'current' });
  expect(checkStageBookmark(step, [{ ...event, time: q('7/3') }])).toMatchObject({ status: 'moved' });
  expect(checkStageBookmark(step, [{ ...event, actorId: 'another-rider' }])).toEqual({ status: 'missing' });
  expect(checkStageBookmark(step, undefined)).toBeUndefined();
  expect(step.at).toBe('1,5');
});

it('rejects malformed notebook payloads instead of discarding authored data', () => {
  const base = { id: 'first', text: 'Keep this', kind: 'table' };
  const malformed = { ...base, table: { caption: 'Table', columns: [{ id: 'c1', label: 't', unit: '' }], rows: [{ id: 'r1', cells: [] }] } };
  expect(() => decodeNotebook([malformed])).toThrow('Invalid table row width');
  expect(() => decodeNotebook([{ ...base, kind: 'future' }])).toThrow('Unknown notebook step kind');
  expect(() => decodeNotebook([{ id: 'first', text: '', stage: { actorId: 'rider', stageId: 'start', label: 'Start' } }])).toThrow('Missing stage bookmark time');
});

it('decodes an exact local experiment time and rejects malformed run identifiers', () => {
  const anchor = { id:'recorded', text:'Measured stock', at:'4/3', workRun:'together' };
  expect(decodeNotebook([anchor])).toEqual([anchor]);
  for (const invalid of [{...anchor,at:undefined}, {...anchor,workRun:['first']}, {...anchor,workRun:'all'}]) {
    expect(() => decodeNotebook([invalid])).toThrow('Invalid experiment bookmark');
  }
});
