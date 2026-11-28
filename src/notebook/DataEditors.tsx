import { useLayoutEffect, useRef } from 'react';
import { ScrollableTable } from '../app/ScrollableTable';
import GraphPlot from './GraphPlot';
import { notebookId, parseCoordinate, type Axis, type NotebookGraph, type NotebookTable } from './model';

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

export function GraphEditor({ graph, onChange }: { graph: NotebookGraph; onChange: (graph: NotebookGraph) => void }) {
  const {editor, newId} = useNewEntryFocus();
  return (
    <fieldset ref={editor} className="notebook-data">
      <legend>График</legend>
      <label className="notebook-field">
        Название графика
        <input value={graph.caption} onChange={(event) => onChange({ ...graph, caption: event.target.value })} />
      </label>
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
                        onChange({ ...graph, points: graph.points.map((item) => item.id === point.id ? next : item) });
                      }}
                    />
                  </label>
                ))}
                <button
                  type="button"
                  className="notebook-icon notebook-delete"
                  aria-label={`Удалить точку ${index + 1}`}
                  onClick={() => onChange({ ...graph, points: graph.points.filter(({ id }) => id !== point.id) })}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="notebook-actions">
            <button type="button" onClick={() => onChange({ ...graph, points: [...graph.points, { id: newId(), x: '', y: '' }] })}>Добавить точку</button>
            <label className="notebook-check">
              <input type="checkbox" checked={graph.connect} onChange={(event) => onChange({ ...graph, connect: event.target.checked })} />
              Соединить точки
            </label>
          </div>
        </div>
      </div>
    </fieldset>
  );
}
