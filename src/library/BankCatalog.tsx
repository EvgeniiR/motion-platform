import { useMemo, useRef, useState, type ReactNode } from 'react';
import { environmentLabels } from '../app/labels';
import type { BankProblem } from '../content/taskbookMetadata';
import type { Environment, Lesson } from '../domain/model';
import CatalogToolbar from './CatalogToolbar';
import { normalizedSearchText, searchTerms } from './search';

const byLabel = new Intl.Collator('ru-RU', { numeric: true });

export default function BankCatalog({ problems, catalog, hidden, preview, onPreview, onFilter }: {
  problems: readonly BankProblem[];
  catalog: readonly Lesson[];
  hidden: boolean;
  preview?: ReactNode;
  onPreview: (lesson: Lesson, card: HTMLButtonElement) => void;
  onFilter: () => void;
}) {
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState('');
  const [environment, setEnvironment] = useState<Environment | ''>('');
  const [publisher, setPublisher] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const listing = useRef<HTMLDivElement>(null);
  const index = useMemo(() => problems.map(problem => ({
    problem,
    text: normalizedSearchText([
      'ЕГЭ', problem.title, problem.family, problem.level, problem.publisher, environmentLabels[problem.environment],
    ].join(' ')),
  })), [problems]);
  const families = useMemo(() => [...new Set(problems.map(problem => problem.family))].sort(byLabel.compare), [problems]);
  const environments = useMemo(() => [...new Set(problems.map(problem => problem.environment))], [problems]);
  const publishers = useMemo(() => [...new Set(problems.map(problem => problem.publisher))].sort(byLabel.compare), [problems]);
  const byId = useMemo(() => new Map(catalog.map(lesson => [lesson.id, lesson])), [catalog]);
  const terms = searchTerms(query);
  const results = index.filter(({ problem, text }) => (
    (!family || problem.family === family)
    && (!environment || problem.environment === environment)
    && (!publisher || problem.publisher === publisher)
    && terms.every(term => text.includes(term))
  ));
  const filtered = Boolean(query || family || environment || publisher);

  function filterChanged() {
    onFilter();
    if (listing.current) listing.current.scrollTop = 0;
  }

  return <section className="lesson-library__body lesson-library__body--ready" aria-label="Задания из банков"
    data-preview={Boolean(preview)} hidden={hidden}>
    <CatalogToolbar count={results.length} extraControl={publishers.length > 1}
      description="Условия открываются на сайтах источников." onReset={filtered ? () => {
        search.current?.focus();
        setQuery('');
        setFamily('');
        setEnvironment('');
        setPublisher('');
        filterChanged();
      } : undefined}>
      <label>Поиск
        <input ref={search} aria-label="Поиск заданий из банков" type="search" placeholder="Название или номер"
          value={query} onChange={event => {
            setQuery(event.target.value);
            filterChanged();
          }}/>
      </label>
      <label>Тема
        <select value={family} onChange={event => {
          setFamily(event.target.value);
          filterChanged();
        }}>
          <option value="">Все темы</option>
          {families.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
      <label>Среда
        <select value={environment} onChange={event => {
          setEnvironment(event.target.value as Environment | '');
          filterChanged();
        }}>
          <option value="">Все среды</option>
          {environments.map(value => <option key={value} value={value}>{environmentLabels[value]}</option>)}
        </select>
      </label>
      {publishers.length > 1 && <label>Источник
        <select value={publisher} onChange={event => {
          setPublisher(event.target.value);
          filterChanged();
        }}>
          <option value="">Все источники</option>
          {publishers.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>}
    </CatalogToolbar>
    <div ref={listing} className="lesson-library__listing">
      {results.length > 0 && <ul className="lesson-library__bank-cards" aria-label="Ссылки на задания из банков">
        {results.map(({ problem }) => {
          const exact = problem.exactLessonId ? byId.get(problem.exactLessonId) : undefined;
          const represented = exact ?? (problem.relatedLessonId ? byId.get(problem.relatedLessonId) : undefined);
          return <li key={problem.id}>
            <a className="lesson-library__bank-link" href={problem.url} target="_blank" rel="noreferrer">
              <span className="lesson-library__card-title">{problem.title}</span>
              <span className="lesson-library__card-detail">
                {problem.publisher} · {problem.level}<span>{environmentLabels[problem.environment]} · {problem.family}</span>
              </span>
              <span className="lesson-library__bank-action">На сайт источника <span aria-hidden="true">↗</span></span>
            </a>
            {represented && <div className="lesson-library__bank-related">
              <button type="button" className="wb-secondary" onClick={event => onPreview(represented, event.currentTarget)}>
                {exact ? 'Разобрать в песочнице' : 'Похожая задача'}
              </button>
              <p>{exact ? 'В сцене исходные числовые данные.' : 'В сцене свои числовые данные.'}</p>
            </div>}
          </li>;
        })}
      </ul>}
    </div>
    {preview}
  </section>;
}
