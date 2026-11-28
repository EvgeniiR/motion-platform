import { useRef, useState } from 'react';

export default function LinkField({ url, label = 'Ссылка на задачу' }: { url: string; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Ссылка скопирована.');
    } catch {
      input.current?.focus();
      input.current?.select();
      setStatus('Ссылка выделена. Скопируйте её в меню устройства или нажмите Ctrl+C.');
    }
  }

  return <div className="taskbook-link">
    <label className="taskbook-field">
      {label}
      <input ref={input} readOnly value={url} onFocus={event => event.currentTarget.select()}/>
    </label>
    <div className="taskbook-actions">
      <button type="button" className="wb-secondary" onClick={() => void copy()}>Скопировать ссылку</button>
      <a href={url} className="wb-text" target="_blank" rel="noopener noreferrer">Открыть ссылку</a>
    </div>
    {status && <p role="status">{status}</p>}
  </div>;
}
