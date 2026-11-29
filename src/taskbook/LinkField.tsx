import { tr } from '../i18n/messages';
import { useLayoutEffect, useRef, useState } from 'react';

export default function LinkField({ url, label = tr('Ссылка на задачу', 'Problem link'), compact }: {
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
      setStatus(tr('Ссылка скопирована.', 'Link copied.'));
    } catch {
      if (input.current) {
        input.current.focus();
        input.current.select();
      } else {
        setManualCopy(true);
      }
      setStatus(tr('Ссылка выделена. Выберите «Копировать» в меню или воспользуйтесь сочетанием клавиш.', 'The link is selected. Choose Copy from the menu or use your keyboard shortcut.'));
    }
  }

  return <div className="taskbook-link" data-compact={compact || undefined}>
    {(!compact || manualCopy) && <label className="taskbook-field">
      {label}
      <input ref={input} readOnly value={url} onFocus={event => event.currentTarget.select()}/>
    </label>}
    <div className="taskbook-actions">
      <button type="button" className={compact ? 'wb-text' : 'wb-secondary'} onClick={() => void copy()}>{tr('Скопировать ссылку', 'Copy link')}</button>
      <a href={url} className="wb-text" target="_blank" rel="noopener noreferrer" aria-label={tr('Открыть ссылку', 'Open link')} title={tr('Открыть ссылку', 'Open link')}>
        {compact ? <span aria-hidden="true">↗</span> : tr('Открыть ссылку', 'Open link')}
      </a>
    </div>
    {status && <p role="status">{status}</p>}
  </div>;
}
