import { describe, expect, it } from 'vitest';
import { catalog } from '../content/catalog';
import type { LessonDocument } from '../library/storage';
import {
  cardPlan, decodeClassVariantSet, defaultVariantSettings, excludedVariantValues, hasVariantRoom, isSceneVariantBasis, newVariantSet,
  removeVariant, replaceVariant, restoreExcludedVariant, variantBasis, variantShortfall, variantStorageLimits,
  variantValuesKey, withTeacherVariant, withVariantCount, withVariantSettings, type StoredVariant,
} from './model';

const values = (rate: string) => ({ rate, distance: '17/3' });
const row = (rate: string): StoredVariant => ({ values: values(rate), source: 'generated' });
const initialSet = () => newVariantSet('lesson identity', { ...defaultVariantSettings, count: 3 }, [row('11'), row('13'), row('15')]);

describe('class variant sets', () => {
  it('adjusts count and numbering while remembering explicit removals and replacements', () => {
    const original = initialSet();
    const replaced = replaceVariant(original, 1, row('25'));
    expect(replaced.variants).toEqual([row('11'), row('25'), row('15')]);
    expect(replaced.count).toBe(3);
    expect(replaceVariant(replaced, 1, row('13'))).toBe(replaced);
    expect(replaceVariant(replaced, 1, row('11'))).toBe(replaced);
    expect(replaceVariant(replaced, 1, row('25'))).toBe(replaced);
    const removed = removeVariant(replaced, 0);
    expect(removed.count).toBe(2);
    expect(excludedVariantValues(removed)).toEqual(['25', '15', '13', '11'].map(values));
    const returned = withTeacherVariant(removed, { distance: '17/3', rate: '13' });
    expect(returned.count).toBe(3);
    expect(returned.variants[2]).toEqual({ source: 'teacher', values: values('13') });
    expect(returned.excluded).toEqual([values('11')]);
    expect(restoreExcludedVariant(returned, 0).excluded).toEqual([]);
    expect(original).toEqual(initialSet());
  });

  it('fills a shortfall before extending the set and repeats the same row numbers', () => {
    const short = removeVariant(withVariantCount(initialSet(), 6, [row('13'), row('25')]), 2);
    expect(short.count).toBe(6);
    expect(variantShortfall(short)).toBe(3);
    expect(cardPlan(short)).toEqual([0, 1, 2]);
    expect(cardPlan(withVariantSettings(short, { repeat: true, print: 'both' }))).toEqual([0, 1, 2, 0, 1, 2]);
    expect(withTeacherVariant(short, values('22')).count).toBe(6);
    const trimmed = withVariantCount(short, 2);
    expect(trimmed.variants).toEqual([row('11'), row('13')]);
    expect(trimmed.excluded).toEqual([values('15')]);
    expect(cardPlan({ ...short, variants: [], repeat: true })).toEqual([]);
  });

  it('bounds the number of live and remembered rows', () => {
    let set = initialSet();
    for (let rate = 100; rate < 305; rate++) set = replaceVariant(set, 1, row(String(rate)));
    expect(set.excluded).toHaveLength(variantStorageLimits.excluded);
    expect(set.excluded[0]).toEqual(values('104'));
    const full = withVariantCount(set, 100, Array.from({ length: 40 }, (_, index) => row(String(index + 500))));
    expect(full.count).toBe(40);
    expect(full.variants).toHaveLength(40);
    expect(hasVariantRoom(full)).toBe(false);
    expect(withTeacherVariant(full, values('29'))).toBe(full);
    expect(decodeClassVariantSet(full)).toEqual(full);
  });

  it('allows different sparse source choices across checked rows', () => {
    const rows: StoredVariant[] = [
      { values: { rate: '25' }, source: 'generated' },
      { values: { distance: '33/7' }, source: 'teacher' },
    ];
    const set = newVariantSet('basis', defaultVariantSettings, rows);
    expect(decodeClassVariantSet(set).variants).toEqual(rows);
    const removed = removeVariant(set, 0);
    expect(decodeClassVariantSet(removed).excluded).toEqual([{ rate: '25' }]);
    const changed = replaceVariant(removed, 0, { values: { minutes: '12' }, source: 'teacher' });
    expect(decodeClassVariantSet(changed).variants).toEqual([{ values: { minutes: '12' }, source: 'teacher' }]);
  });

  it('round-trips the teacher’s exact card instructions alongside older sets without them', () => {
    const original = initialSet();
    const instruction = '  Make a diagram.\nОбъясните ответ.';
    const instructed = newVariantSet(original.basis, { ...original, instruction }, original.variants);
    expect(decodeClassVariantSet(JSON.parse(JSON.stringify(instructed)))).toEqual({ ...original, instruction });
    const cleared = withVariantSettings(instructed, { instruction: '' });
    expect(cleared).not.toHaveProperty('instruction');
    expect(decodeClassVariantSet(cleared)).toEqual(original);
  });

  it('archives choices from a checked row and rejects data outside the wire shape', () => {
    const checked = { ...row('25'), answer: 'private exact answer', solution: {}, warnings: [] };
    const set = newVariantSet('basis', defaultVariantSettings, [checked]);
    expect(set.variants).toEqual([row('25')]);
    expect(variantValuesKey({ c: '1', a: '2' })).toBe(variantValuesKey({ a: '2', c: '1' }));
    const invalid = [
      { ...set, count: 1 },
      { ...set, count: 2.5 },
      { ...set, perPage: 3 },
      { ...set, drawing: 'false' },
      { ...set, print: 'solutions' },
      { ...set, instruction: 1 },
      { ...set, instruction: 'A'.repeat(variantStorageLimits.instructionLength + 1) },
      { ...set, basis: 'a'.repeat(variantStorageLimits.basisLength + 1) },
      { ...set, variants: [checked] },
      { ...set, variants: [row('2/4')] },
      { ...set, variants: [row('1/0')] },
      { ...set, variants: [{ source: 'teacher', values: { ['я'.repeat(520)]: '1', ['ю'.repeat(520)]: '2' } }] },
      { ...set, variants: [row('25'), { source: 'teacher', values: { distance: '17/3', rate: '25' } }] },
      { ...set, excluded: [values('25')] },
      { ...set, excluded: Array.from({ length: 201 }, (_, index) => values(String(index + 100))) },
    ];
    for (const candidate of invalid) expect(() => decodeClassVariantSet(candidate)).toThrow('Invalid class variants');
  });
});

describe('class variant set basis', () => {
  const base: LessonDocument = {
    version: 3,
    lesson: structuredClone(catalog[0]),
    notes: [{ id: 'draft', text: 'My notes' }],
    statement: {
      version: 1, nodes: [
        { id: 'prose', kind: 'text', text: '  Read these facts.\n' },
        { id: 'question', kind: 'reference', reference: { kind: 'question' } },
      ],
    },
  };
  base.lesson.parameters.push({ id: 'sample', label: 'w', value: '137/123', unit: 'km/h', given: false });

  it('ignores local presentation state, record IDs, saved versions and trial unknowns', () => {
    const changed = structuredClone(base);
    changed.version = 7;
    changed.notes = [];
    changed.lesson.id = 'copy';
    changed.lesson.title = 'Renamed version';
    changed.lesson.scene.duration = '99';
    changed.lesson.scene.actors[0].color = '#123abc';
    changed.lesson.parameters.at(-1)!.value = '909/77';
    changed.statement!.nodes[0].id = 'new-prose-id';
    changed.classVariants = initialSet();
    const reversed = JSON.parse(JSON.stringify(changed, (_key, input) => input && typeof input === 'object' && !Array.isArray(input)
      ? Object.fromEntries(Object.entries(input).reverse()) : input));
    const basis = variantBasis(base);
    expect(variantBasis(reversed)).toBe(basis);
    expect(basis).not.toContain('137/123');
    expect(basis).not.toContain('My notes');
  });

  it('remembers the explicit scene choice while retaining the authored condition in its identity', () => {
    const sceneBasis = variantBasis(base, 'scene');
    expect(isSceneVariantBasis(sceneBasis)).toBe(true);
    expect(isSceneVariantBasis(variantBasis(base))).toBe(false);
    expect(variantBasis(base)).toBe(variantBasis(base, 'authored'));
    expect(sceneBasis).not.toBe(variantBasis(base, 'authored'));
    const changed = structuredClone(base);
    changed.statement!.nodes[0] = { id: 'prose', kind: 'text', text: 'A new authored condition.' };
    expect(variantBasis(changed, 'scene')).not.toBe(sceneBasis);
  });

  it('changes when a real source, premise, question, reference or authored wording changes', () => {
    const changes = [
      (doc: LessonDocument) => { doc.lesson.scene.actors[0].stages[0].rate = '77'; },
      (doc: LessonDocument) => { doc.lesson.scene.extent = '12345'; },
      (doc: LessonDocument) => { doc.lesson.parameters.at(-1)!.given = true; },
      (doc: LessonDocument) => { doc.lesson.parameters.at(-1)!.domain = { min: '1' }; },
      (doc: LessonDocument) => { doc.lesson.question = { kind: 'custom', text: 'How far?' }; },
      (doc: LessonDocument) => { doc.lesson.relations = [{ id: 'relation', left: '1', right: '2', unit: 'min' }]; },
      (doc: LessonDocument) => { doc.statement!.nodes[0] = { id: 'prose', kind: 'text', text: ' Read these facts.\n' }; },
      (doc: LessonDocument) => { doc.statement!.nodes[1] = { id: 'question', kind: 'reference', reference: { kind: 'scene', field: 'extent' } }; },
    ];
    for (const change of changes) {
      const changed = structuredClone(base);
      change(changed);
      expect(variantBasis(changed)).not.toBe(variantBasis(base));
    }
    expect(variantBasis({ lesson: base.lesson, statementOverride: 'Sentence A' }))
      .not.toBe(variantBasis({ lesson: base.lesson, statementOverride: 'Sentence B' }));
  });
});
