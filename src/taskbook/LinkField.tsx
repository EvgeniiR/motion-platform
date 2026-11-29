import { useLayoutEffect, useRef, useState } from 'react';

export default function LinkField({ url, label = 'Ссылка на задачу', compact }: {
  url: string;
  label?: string;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const [manualCopy, setManualCopy] = useState(false);

  useLayoutEffect(() => {
    if (manualCopy) input.current?.focus();
  }, [manualCopy]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setManualCopy(false);
      setStatus('Ссылка скопирована.');
    } catch {
      if (input.current) {
        input.current.focus();
        input.current.select();
      } else {
        setManualCopy(true);
      }
      setStatus('Ссылка выделена. Скопируйте её в меню устройства или нажмите Ctrl+C.');
    }
  }

  return <div className="taskbook-link" data-compact={compact || undefined}>
    {(!compact || manualCopy) && <label className="taskbook-field">
      {label}
      <input ref={input} readOnly value={url} onFocus={event => event.currentTarget.select()}/>
    </label>}
    <div className="taskbook-actions">
      <button type="button" className={compact ? 'wb-text' : 'wb-secondary'} onClick={() => void copy()}>Скопировать ссылку</button>
      <a href={url} className="wb-text" target="_blank" rel="noopener noreferrer" aria-label="Открыть ссылку" title="Открыть ссылку">
        {compact ? <span aria-hidden="true">↗</span> : 'Открыть ссылку'}
      </a>
    </div>
    {status && <p role="status">{status}</p>}
  </div>;
}
