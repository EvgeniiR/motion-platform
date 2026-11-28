import { useEffect, useMemo, useState } from 'react';
import type { LessonDocument } from '../library/storage';
import { createTaskbookClient, type TaskbookTransport } from './client';
import { parseTaskLink, withoutTaskLink, type TaskLink } from './links';
import { BrowseTasks, PreviewTask } from './PublicTaskbook';
import OwnerTaskbook from './OwnerTaskbook';
import './taskbook.css';

export interface TaskbookProps {
  transport: TaskbookTransport;
  document: LessonDocument;
  onOpen: (copy: LessonDocument) => void;
  onRequestSignIn: () => void;
}

export default function Taskbook({ transport, document, onOpen, onRequestSignIn }: TaskbookProps) {
  const client = useMemo(() => createTaskbookClient(transport), [transport]);
  const [tab, setTab] = useState<'browse' | 'owner'>();
  const [preview, setPreview] = useState<TaskLink | 'invalid' | undefined>(
    () => parseTaskLink(new URL(window.location.href)),
  );

  useEffect(() => {
    const onNavigate = () => {
      setTab(undefined);
      setPreview(parseTaskLink(new URL(window.location.href)));
    };
    window.addEventListener('popstate', onNavigate);
    return () => window.removeEventListener('popstate', onNavigate);
  }, []);

  function closePreview() {
    const location = new URL(window.location.href);
    if (parseTaskLink(location) !== undefined) {
      window.history.replaceState(window.history.state, '', withoutTaskLink(location));
    }
    setPreview(undefined);
  }

  return <>
    <button type="button" className="wb-library-link taskbook-trigger" aria-haspopup="dialog"
      onClick={() => setTab('browse')}>Задачник</button>
    {tab === 'browse' && <BrowseTasks client={client}
      onClose={() => setTab(undefined)}
      onInspect={setPreview}
      onManage={() => setTab('owner')}/>}
    {tab === 'owner' && <OwnerTaskbook client={client} document={document}
      onClose={() => setTab(undefined)}
      onBack={() => setTab('browse')}
      onRequestSignIn={() => {
        setTab(undefined);
        onRequestSignIn();
      }}/>}
    {preview && <PreviewTask key={preview === 'invalid' ? preview : preview.kind + ':' + preview.token} client={client} target={preview} document={document} onClose={closePreview}
      onBack={tab === 'browse' ? closePreview : undefined}
      onOpen={copy => {
        closePreview();
        setTab(undefined);
        onOpen(copy);
      }}/>}
  </>;
}
