import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
import type { ReactNode } from 'react';

const russianPlural = new Intl.PluralRules('ru');
const resultLabels: Record<Intl.LDMLPluralRule, string> = {
  zero: 'задач', one: 'задача', two: 'задачи', few: 'задачи', many: 'задач', other: 'задач',
};

export default function CatalogToolbar({ children, count, extraControl, onReset, description }: {
  children: ReactNode;
  count: number;
  extraControl?: boolean;
  onReset?: () => void;
  description?: string;
}) {
  const results = count > 0
    ? tr('{{0}} {{1}}', count === 1 ? '{{0}} problem' : '{{0}} problems',
      count.toLocaleString(appLocale()), resultLabels[russianPlural.select(count)])
    : tr('По выбранным фильтрам задач нет.', 'No problems match these filters.');
  return <div className="lesson-library__browse">
    <div className="lesson-library__filters" data-extra-control={extraControl || undefined}>
      {children}
    </div>
    <div className="lesson-library__result-bar">
      <div>
        <p role="status">{results}</p>
        {description && <p>{description}</p>}
      </div>
      {onReset && <button type="button" className="wb-text" onClick={onReset}>{tr('Сбросить фильтры', 'Clear filters')}</button>}
    </div>
  </div>;
}
