import { tr } from '../i18n/messages';
import { useEffect, useState } from 'react';
import { isUnavailableTaskLink, taskbookError, type TaskbookClient, type TaskDetails } from './client';
import type { TaskLink } from './links';

type TaskPreview =
  | { kind: 'loading' }
  | { kind: 'ready'; record: TaskDetails }
  | { kind: 'error'; message: string; retryable?: boolean };

export function useTaskPreview(client: TaskbookClient | undefined, target: TaskLink | 'invalid', checking = false) {
  const [result, setResult] = useState<TaskPreview>({ kind: 'loading' });
  const [attempt, retry] = useState(0);

  useEffect(() => {
    if (!client || target === 'invalid') return;
    let current = true;
    setResult({ kind: 'loading' });
    void client.read(target).then(record => {
      if (current) setResult({ kind: 'ready', record });
    }, error => {
      if (current) setResult({
        kind: 'error', message: taskbookError(error), retryable: !isUnavailableTaskLink(error),
      });
    });
    return () => { current = false; };
  }, [client, target, attempt]);

  let preview = result;
  if (target === 'invalid') preview = { kind: 'error', message: tr('Эта ссылка больше недоступна.', 'This link is no longer available.') };
  else if (!client && !checking) preview = {
    kind: 'error', message: tr('Не удалось подключиться к задачнику. Обновите страницу после подключения.', 'Couldn’t reach the problem book. Reload the page after reconnecting.'),
  };

  return { preview, reload: () => retry(n => n + 1) };
}
