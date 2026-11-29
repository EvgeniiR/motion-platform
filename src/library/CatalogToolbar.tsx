import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
import { useId, type ReactNode } from 'react';
import { catalogDifficultyLevels } from '../content/catalogDifficulty';
import ReadyTaskLevel from './ReadyTaskLevel';

const russianPlural = new Intl.PluralRules('ru');
const resultLabels: Record<Intl.LDMLPluralRule, string> = {
  zero: 'задач', one: 'задача', two: 'задачи', few: 'задачи', many: 'задач', other: 'задач',
};

function DifficultyGuide() {
  const guideId = useId();
  const headingId = useId();
  const title = tr('Шкала сложности', 'Difficulty guide');
  return <>
    <button className="wb-text" type="button" popoverTarget={guideId}>{title}</button>
    <section className="lesson-library__difficulty-guide" id={guideId} popover="auto" aria-labelledby={headingId}>
      <header>
        <h3 id={headingId}>{title}</h3>
        <button className="lesson-library__close" type="button" popoverTarget={guideId} popoverTargetAction="hide"
          aria-label={tr('Закрыть шкалу сложности', 'Close difficulty guide')}><span aria-hidden="true">×</span></button>
      </header>
      <dl>
        {catalogDifficultyLevels.map(level => <div key={level.id}>
          <dt><ReadyTaskLevel level={level} /></dt>
          <dd>{level.description}</dd>
        </div>)}
      </dl>
    </section>
  </>;
}

export default function CatalogToolbar({ children, count, onReset }: {
  children: ReactNode;
  count: number;
  onReset?: () => void;
}) {
  const results = count > 0
    ? tr('{{0}} {{1}}', count === 1 ? '{{0}} problem' : '{{0}} problems',
      count.toLocaleString(appLocale()), resultLabels[russianPlural.select(count)])
    : tr('По выбранным фильтрам задач нет.', 'No problems match these filters.');
  return <div className="lesson-library__browse">
    <div className="lesson-library__filters">
      {children}
    </div>
    <div className="lesson-library__result-bar">
      <p role="status">{results}</p>
      <div className="lesson-library__result-actions">
        <DifficultyGuide />
        {onReset && <button type="button" className="wb-text" onClick={onReset}>{tr('Сбросить фильтры', 'Clear filters')}</button>}
      </div>
    </div>
  </div>;
}
