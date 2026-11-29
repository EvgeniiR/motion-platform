import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { environmentLabels } from '../app/labels';
import type { BankSetting, CatalogBankProblem } from '../content/taskbookMetadata';
import type { Lesson } from '../domain/model';
import CatalogToolbar from './CatalogToolbar';
import { normalizedSearchText, searchTerms } from './search';

function filterOptions(problems: readonly CatalogBankProblem[], field: 'family' | 'publisher') {
  const collator = new Intl.Collator(appLocale(), { numeric: true });
  const keyField = field === 'family' ? 'familyKey' : 'publisherKey';
  const labels = new Map(problems.map(problem => [problem[keyField], problem[field]]));
  return [...labels].sort((left, right) => collator.compare(left[1], right[1]));
}

function settingLabel(setting: BankSetting): string {
  if (setting === 'sea') return tr('Море', 'Sea');
  if (setting === 'sea-air') return tr('Море и воздух', 'Sea and air');
  return environmentLabels[setting];
}

function BankCard({ problem, exact, onPreview }: {
  problem: CatalogBankProblem;
  exact?: Lesson;
  onPreview: (lesson: Lesson, card: HTMLButtonElement) => void;
}) {
  const id = useId();
  const name = `${id}-open ${id}-title`;
  const body = <>
    <span className="lesson-library__card-title" id={`${id}-title`}>{problem.title}</span>
    <span className="lesson-library__card-detail">
      {problem.publisher} · {problem.level}<span>{problem.environment ? settingLabel(problem.environment) + ' · ' : ''}{problem.family}</span>
    </span>
    <span className="lesson-library__bank-action">
      <span id={`${id}-open`}>{tr('Открыть задачу', 'Open problem')}</span> <span aria-hidden="true">{exact ? '→' : '↗'}</span>
    </span>
  </>;
  return <li>
    {exact ? <button className="lesson-library__bank-open" type="button" aria-labelledby={name}
      onClick={event => onPreview(exact, event.currentTarget)}>{body}</button>
      : <a className="lesson-library__bank-open" href={problem.url} target="_blank" rel="noopener noreferrer"
        aria-labelledby={name} aria-describedby={`${id}-destination`}>
        {body}
        <span className="lesson-library__bank-destination" id={`${id}-destination`}>
          {tr('На сайте источника, в новой вкладке', 'On the publisher’s site, in a new tab')}
        </span>
      </a>}
  </li>;
}

export default function BankCatalog({ problems, catalog, hidden, preview, onPreview, onFilter }: {
  problems: readonly CatalogBankProblem[];
  catalog: readonly Lesson[];
  hidden: boolean;
  preview?: ReactNode;
  onPreview: (lesson: Lesson, card: HTMLButtonElement) => void;
  onFilter: () => void;
}) {
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState('');
  const [environment, setEnvironment] = useState<BankSetting | ''>('');
  const [publisher, setPublisher] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const listing = useRef<HTMLDivElement>(null);
  const index = useMemo(() => problems.map(problem => ({
    problem,
    text: normalizedSearchText([
      tr('ЕГЭ', 'EGE exam'), problem.title, problem.family, problem.level, problem.publisher,
      problem.environment ? settingLabel(problem.environment) : '',
    ].join(' ')),
  })), [problems]);
  const families = useMemo(() => filterOptions(problems, 'family'), [problems]);
  const environments = useMemo(() => [...new Set(problems.flatMap(problem => problem.environment ? [problem.environment] : []))], [problems]);
  const publishers = useMemo(() => filterOptions(problems, 'publisher'), [problems]);
  const byId = useMemo(() => new Map(catalog.map(lesson => [lesson.id, lesson])), [catalog]);
  const terms = searchTerms(query);
  const results = index.filter(({ problem, text }) => (
    (!family || problem.familyKey === family)
    && (!environment || problem.environment === environment)
    && (!publisher || problem.publisherKey === publisher)
    && terms.every(term => text.includes(term))
  ));
  const filtered = Boolean(query || family || environment || publisher);

  function filterChanged() {
    onFilter();
    if (listing.current) listing.current.scrollTop = 0;
  }

  return <section className="lesson-library__body lesson-library__body--ready" aria-label={tr('ФИПИ и «Решу ЕГЭ»', 'FIPI and Reshu EGE')}
    data-preview={Boolean(preview)} hidden={hidden}>
    <CatalogToolbar count={results.length} extraControl={publishers.length > 1}
      description={tr('Если есть модель, задача откроется здесь. Ссылка ↗ откроет задачу на сайте источника.', 'If a model is available, the problem opens here. A link marked ↗ opens the problem on the publisher’s website.')}
      onReset={filtered ? () => {
        search.current?.focus();
        setQuery('');
        setFamily('');
        setEnvironment('');
        setPublisher('');
        filterChanged();
      } : undefined}>
      <label>{tr('Поиск', 'Search')}
        <input ref={search} aria-label={tr('Поиск задач ФИПИ и «Решу ЕГЭ»', 'Search FIPI and Reshu EGE problems')}
          type="search" placeholder={tr('Название или номер', 'Title or number')}
          value={query} onChange={event => {
            setQuery(event.target.value);
            filterChanged();
          }}/>
      </label>
      <label>{tr('Тема', 'Topic')}
        <select value={family} onChange={event => {
          setFamily(event.target.value);
          filterChanged();
        }}>
          <option value="">{tr('Все темы', 'All topics')}</option>
          {families.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label>{tr('Среда', 'Setting')}
        <select value={environment} onChange={event => {
          setEnvironment(event.target.value as BankSetting | '');
          filterChanged();
        }}>
          <option value="">{tr('Все среды', 'All settings')}</option>
          {environments.map(value => <option key={value} value={value}>{settingLabel(value)}</option>)}
        </select>
      </label>
      {publishers.length > 1 && <label>{tr('Источник', 'Source')}
        <select value={publisher} onChange={event => {
          setPublisher(event.target.value);
          filterChanged();
        }}>
          <option value="">{tr('Все источники', 'All sources')}</option>
          {publishers.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>}
    </CatalogToolbar>
    <div ref={listing} className="lesson-library__listing">
      {results.length > 0 && <ul className="lesson-library__bank-cards" aria-label={tr('Задачи ФИПИ и «Решу ЕГЭ»', 'FIPI and Reshu EGE problems')}>
        {results.map(({ problem }) => <BankCard key={problem.id} problem={problem}
          exact={problem.exactLessonId ? byId.get(problem.exactLessonId) : undefined} onPreview={onPreview} />)}
      </ul>}
    </div>
    {preview}
  </section>;
}
