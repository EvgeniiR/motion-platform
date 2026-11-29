import type { ReactNode } from 'react';

const plural = new Intl.PluralRules('ru');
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
  return <div className="lesson-library__browse">
    <div className="lesson-library__filters" data-extra-control={extraControl || undefined}>
      {children}
    </div>
    <div className="lesson-library__result-bar">
      <div>
        <p role="status">
          {count > 0 ? count + ' ' + resultLabels[plural.select(count)] : 'По выбранным фильтрам задач нет.'}
        </p>
        {description && <p>{description}</p>}
      </div>
      {onReset && <button type="button" className="wb-text" onClick={onReset}>Сбросить фильтры</button>}
    </div>
  </div>;
}
