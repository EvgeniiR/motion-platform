import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { Lesson } from '../domain/model';
import { expandPredictionY, predictionHeading } from './prediction';
import { Icon } from '../app/ui';
import { ScrollableTable } from '../app/ScrollableTable';
import GraphPlot from './GraphPlot';
import { ComparePredictionButton, PredictionComparisonStatus, type PredictionComparison } from './PredictionComparison';
import { parseCoordinate, notebookId, validPredictionBounds, type PredictionBounds, type Axis, type GraphPoint, type NotebookGraph, type NotebookTable } from './model';

function useNewEntryFocus() {
  const editor = useRef<HTMLFieldSetElement>(null);
  const pendingId = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (!pendingId.current) return;
    editor.current?.querySelector<HTMLElement>(`[data-entry="${CSS.escape(pendingId.current)}"] :is(input, textarea)`)?.focus();
    pendingId.current = undefined;
  });
  function newId() {
    const id = notebookId();
    pendingId.current = id;
    return id;
  }
  return {editor, newId};
}

interface AxisFieldsProps {
  name: string;
  axis: Axis;
  onChange: (axis: Axis) => void;
  wrapName?: boolean;
}

function AxisFields({ name, axis, onChange, wrapName }: AxisFieldsProps) {
  const nameField = {
    'aria-label': `Название ${name}`,
    value: axis.label,
    placeholder: 'Название',
  };
  const rename = (label: string) => onChange({ ...axis, label });
  return (
    <div className="notebook-axis-fields">
      {wrapName ? (
        <div className="notebook-column-name" data-value={axis.label}>
          <textarea {...nameField} rows={1} onChange={(event) => rename(event.target.value)} />
        </div>
      ) : <input {...nameField} onChange={(event) => rename(event.target.value)} />}
      <input aria-label={`Единица ${name}`} value={axis.unit} placeholder="Единица" onChange={(event) => onChange({ ...axis, unit: event.target.value })} />
    </div>
  );
}

export function TableEditor({ table, onChange }: { table: NotebookTable; onChange: (table: NotebookTable) => void }) {
  const { columns, rows } = table;
  const {editor, newId} = useNewEntryFocus();

  function removeColumn(index: number) {
    onChange({
      ...table,
      columns: columns.filter((_, col) => col !== index),
      rows: rows.map((row) => ({ ...row, cells: row.cells.filter((_, col) => col !== index) })),
    });
  }

  function addColumn() {
    onChange({
      ...table,
      columns: [...columns, { id: newId(), label: '', unit: '' }],
      rows: rows.map((row) => ({ ...row, cells: [...row.cells, ''] })),
    });
  }

  return (
    <fieldset ref={editor} className="notebook-data">
      <legend>Таблица</legend>
      <label className="notebook-field">
        Название таблицы
        <input value={table.caption} onChange={(event) => onChange({ ...table, caption: event.target.value })} />
      </label>
      <ScrollableTable className="notebook-table-scroll" label="Ячейки и заголовки таблицы">
        <table className="notebook-table" aria-label={table.caption || 'Таблица решения'}>
          <thead>
            <tr>
              <th scope="col">№</th>
              {columns.map((col, index) => (
                <th scope="col" key={col.id} data-entry={col.id}>
                  <AxisFields name={`столбца ${index + 1}`} axis={col} wrapName onChange={(axis) => {
                    onChange({ ...table, columns: columns.map((item) => item.id === col.id ? { ...col, ...axis } : item) });
                  }} />
                  {columns.length > 1 && (
                    <button type="button" className="notebook-icon notebook-delete" aria-label={`Удалить столбец ${index + 1}`} onClick={() => removeColumn(index)}>
                      <span aria-hidden="true">×</span>
                    </button>
                  )}
                </th>
              ))}
              <th scope="col"><span className="notebook-visually-hidden">Действия</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={row.id} data-entry={row.id}>
                <th scope="row">{rowIndex + 1}</th>
                {row.cells.map((cell, columnIndex) => (
                  <td key={columns[columnIndex].id}>
                    <input
                      aria-label={`Строка ${rowIndex + 1}, столбец ${columnIndex + 1}`}
                      value={cell}
                      onChange={(event) => {
                        const cells = row.cells.map((item, col) => col === columnIndex ? event.target.value : item);
                        onChange({ ...table, rows: rows.map((item) => item.id === row.id ? { ...row, cells } : item) });
                      }}
                    />
                  </td>
                ))}
                <td>
                  <button type="button" className="notebook-icon notebook-delete" aria-label={`Удалить строку ${rowIndex + 1}`} onClick={() => onChange({ ...table, rows: rows.filter(({ id }) => id !== row.id) })}>
                    <span aria-hidden="true">×</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollableTable>
      <div className="notebook-actions">
        <button type="button" onClick={() => onChange({ ...table, rows: [...rows, { id: newId(), cells: columns.map(() => '') }] })}>Добавить строку</button>
        <button type="button" onClick={addColumn}>Добавить столбец</button>
      </div>
    </fieldset>
  );
}

function PredictionScale({bounds, apply}: {bounds:PredictionBounds; apply:(bounds:PredictionBounds) => void}) {
  const [draft, setDraft] = useState(bounds);
  const boundsFields = [
    ['xMax','Конец шкалы времени, мин'],
    ['yMin','Нижняя граница оси y'],
    ['yMax','Верхняя граница оси y'],
  ] as const;
  return <div className="notebook-scale">
    {boundsFields.map(([field,label]) => <label className="notebook-field" key={field}>{label}
      <input value={draft[field]} onChange={event => setDraft({...draft,[field]:event.target.value})}/>
    </label>)}
    <button type="button" disabled={!validPredictionBounds(draft)} onClick={() => apply(draft)}>Применить масштаб</button>
  </div>;
}

export function GraphEditor({graph, lesson, onChange, comparison}: {
  graph: NotebookGraph;
  lesson: Lesson;
  onChange: (graph: NotebookGraph) => void;
  comparison?: PredictionComparison;
}) {
  const {editor, newId} = useNewEntryFocus();
  const prediction = graph.prediction;
  const heading = predictionHeading(graph, lesson);
  const coordinatesId = useId();
  const [coordinatesOpen, setCoordinatesOpen] = useState(false);
  const [selected, setSelected] = useState<string>();
  const active = graph.points.find(point => point.id === selected);
  const [history, setHistory] = useState<NotebookGraph[]>([]);

  function change(next: NotebookGraph) {
    if (prediction) setHistory(previous => [...previous.slice(-19), graph]);
    onChange(next);
  }
  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory(history.slice(0,-1));
    onChange(previous);
  }
  function draw(point: GraphPoint) {
    const points = graph.points.some(previous => previous.id === point.id)
      ? graph.points.map(previous => previous.id === point.id ? point : previous)
      : [...graph.points, point];
    change({...graph, points});
  }
  const title = <label className="notebook-field">
    Название графика
    <input value={graph.caption} placeholder={heading?.label} onChange={event => change({...graph, caption:event.target.value})}/>
  </label>;
  const pointEditor = (
    <div className="notebook-point-editor">
      <ul className="notebook-points">
        {graph.points.map((point, index) => (
          <li className="notebook-point-row" key={point.id} data-entry={point.id}>
            {(['x', 'y'] as const).map((coordinate) => (
              <label className="notebook-field" key={coordinate}>
                {coordinate} · точка {index + 1}
                <input
                  value={point[coordinate]}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(point[coordinate].trim() && !parseCoordinate(point[coordinate]))}
                  onChange={(event) => {
                    const next = { ...point, [coordinate]: event.target.value };
                    change({ ...graph, points: graph.points.map((item) => item.id === point.id ? next : item) });
                  }}
                />
              </label>
            ))}
            <button
              type="button"
              className="notebook-icon notebook-delete"
              aria-label={`Удалить точку ${index + 1}`}
              onClick={() => change({ ...graph, points: graph.points.filter(({ id }) => id !== point.id) })}
            >
              <span aria-hidden="true">×</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="notebook-actions">
        <button type="button" onClick={() => change({ ...graph, points: [...graph.points, { id: newId(), x: '', y: '' }] })}>Добавить точку</button>
        <label className="notebook-check">
          <input type="checkbox" checked={graph.connect} onChange={(event) => change({ ...graph, connect: event.target.checked })} />
          Соединить точки
        </label>
      </div>
    </div>
  );
  if (prediction && heading) return (
    <fieldset ref={editor} className="notebook-data notebook-prediction" tabIndex={-1}>
      <legend>{heading.label}</legend>
      {heading.caption && <p className="notebook-authored-caption">{heading.caption}</p>}
      <div className="notebook-draw-options">
        <p className="notebook-hint">Коснитесь сетки, чтобы добавить точку. Перетащите её, чтобы изменить положение.</p>
        <button type="button" onClick={() => change({
          ...graph,prediction:{...prediction,bounds:expandPredictionY(prediction.bounds,graph.points)},
        })}>Расширить шкалу y</button>
      </div>
      <GraphPlot graph={graph} label={heading.label} onDraw={draw} onPick={setSelected} selected={selected} comparison={comparison?.points}/>
      {active && <output className="notebook-point-reading">Точка ({active.x}; {active.y})</output>}
      <div className="notebook-actions notebook-prediction-actions">
        <button type="button" disabled={!history.length} onClick={undo}><Icon name="undo"/>Отменить изменение графика</button>
        {comparison && <ComparePredictionButton graph={graph} comparison={comparison}/>}
      </div>
      <PredictionComparisonStatus comparison={comparison}/>
      <div>
        <button type="button" className="notebook-disclose" aria-expanded={coordinatesOpen} aria-controls={coordinatesId}
          onClick={() => setCoordinatesOpen(!coordinatesOpen)}><Icon name="chevron"/>Координаты точек</button>
        <div id={coordinatesId} hidden={!coordinatesOpen}>{pointEditor}</div>
      </div>
      <details>
        <summary>Масштаб и название</summary>
        {title}
        <PredictionScale key={JSON.stringify(prediction.bounds)} bounds={prediction.bounds}
          apply={bounds => change({...graph,prediction:{...prediction,bounds}})}/>
      </details>
    </fieldset>
  );
  return (
    <fieldset ref={editor} className="notebook-data">
      <legend>График</legend>
      {title}
      <div className="notebook-axes">
        <div className="notebook-field" role="group" aria-label="Ось x">
          <span>Ось x</span>
          <AxisFields name="оси x" axis={graph.xAxis} onChange={(xAxis) => onChange({ ...graph, xAxis })} />
        </div>
        <div className="notebook-field" role="group" aria-label="Ось y">
          <span>Ось y</span>
          <AxisFields name="оси y" axis={graph.yAxis} onChange={(yAxis) => onChange({ ...graph, yAxis })} />
        </div>
      </div>
      <div className="notebook-graph-work">
        <GraphPlot graph={graph} />
        {pointEditor}
      </div>
    </fieldset>
  );
}
