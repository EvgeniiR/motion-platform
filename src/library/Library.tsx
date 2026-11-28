import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { lessonLinkUrl } from '../app/lessonLinks';
import type { Lesson } from '../domain/model';
import { describeDomainError, DomainError } from '../domain/validation';
import { generateStatement } from '../content/catalog';
import { environmentLabels } from '../app/labels';
import { listLessons, loadLesson, SAVED_LESSON_PREFIX, type LessonDocument } from './storage';
import LinkField from '../taskbook/LinkField';
import type { BuiltinLink } from './builtinLinks';
import { storageErrorMessage } from './storageMessages';
import './library.css';

interface LibraryProps {
  catalog: readonly Lesson[];
  initialLink?: BuiltinLink;
  onOpen: (doc: LessonDocument, source: 'built-in' | 'saved') => void;
  onClose: () => void;
}

interface LibraryListing {
  lessons: ReturnType<typeof listLessons>;
  unreadable: number;
  error?: string;
}

function previewBuiltin(lesson: Lesson): { id: string; doc: LessonDocument } {
  return { id: lesson.id, doc: { version: 2, lesson, notes: [] } };
}

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
const plural = new Intl.PluralRules('ru');
const noteLabels: Record<Intl.LDMLPluralRule, string> = {
  zero: 'шагов решения',
  one: 'шаг решения',
  two: 'шага решения',
  few: 'шага решения',
  many: 'шагов решения',
  other: 'шагов решения',
};

function readListing(): LibraryListing {
  let unreadable = 0;
  try {
    const lessons = listLessons((count) => { unreadable = count; });
    return { lessons, unreadable };
  } catch (error) {
    return { lessons: [], unreadable, error: storageErrorMessage(error) };
  }
}

export default function Library({ catalog, initialLink, onOpen, onClose }: LibraryProps) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const lastCard = useRef<HTMLButtonElement>(null);
  const [collection, setCollection] = useState<'built-in' | 'saved'>('built-in');
  const [listing, setListing] = useState(readListing);
  const [preview, setPreview] = useState<{ id: string; doc: LessonDocument } | undefined>(
    () => initialLink?.kind === 'found' ? previewBuiltin(initialLink.lesson) : undefined,
  );
  const [previewError, setPreviewError] = useState<string | undefined>(
    () => initialLink?.kind === 'invalid' ? 'Эта ссылка на готовый урок недействительна.' : undefined,
  );
  const [openError, setOpenError] = useState<string>();

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { element.close(); };
  }, []);

  useLayoutEffect(() => {
    if (!window.matchMedia('(max-width: 640px)').matches) return;
    if (preview) previewHeading.current?.focus();
    else lastCard.current?.focus();
  }, [preview]);

  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === null || event.key.startsWith(SAVED_LESSON_PREFIX)) {
        setListing(readListing());
      }
    }
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);

  function selectCollection(next: typeof collection) {
    if (next === collection) return;
    lastCard.current = null;
    setCollection(next);
    setPreview(undefined);
    setPreviewError(undefined);
    setOpenError(undefined);
    if (next === 'saved') setListing(readListing());
  }

  function previewSaved(id: string) {
    setPreviewError(undefined);
    try {
      const doc = loadLesson(id);
      if (doc) {
        setPreview({ id, doc });
      } else {
        setPreview(undefined);
        setPreviewError('Этот урок больше недоступен на устройстве.');
        setListing(readListing());
      }
    } catch (error) {
      setPreview(undefined);
      setPreviewError(storageErrorMessage(error));
      setListing(readListing());
    }
  }

  function openPreview(doc: LessonDocument) {
    setOpenError(undefined);
    try {
      onOpen(structuredClone(doc), collection);
    } catch (error) {
      setOpenError(error instanceof DomainError ? describeDomainError(error) : storageErrorMessage(error));
    }
  }

  const cards = collection === 'built-in'
    ? catalog.map((lesson) => ({ id: lesson.id, title: lesson.title, detail: environmentLabels[lesson.scene.environment], lesson }))
    : listing.lessons.map(({ id, title, updated }) => ({ id, title, detail: dateFormat.format(new Date(updated)), lesson: undefined }));

  return (
    <dialog
      ref={dialog}
      className="lesson-library"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <header className="lesson-library__header">
        <h2 id={titleId}>Библиотека уроков</h2>
        <button className="lesson-library__close" type="button" onClick={onClose} aria-label="Закрыть библиотеку">
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <div className="lesson-library__collections" role="group" aria-label="Коллекции уроков">
        <button type="button" aria-pressed={collection === 'built-in'} onClick={() => selectCollection('built-in')}>
          Готовые уроки
        </button>
        <button type="button" aria-pressed={collection === 'saved'} onClick={() => selectCollection('saved')}>
          Мои уроки
        </button>
      </div>
      <div className="lesson-library__body" data-preview={Boolean(preview)}>
        <div className="lesson-library__listing">
          {collection === 'saved' && (
            <>
              {listing.error && <p className="lesson-library__notice" role="alert">{listing.error}</p>}
              {listing.unreadable > 0 && (
                <p className="lesson-library__notice" role="status">
                  Некоторые уроки не открываются в этой версии. Их данные сохранены на устройстве.
                </p>
              )}
            </>
          )}
          {previewError && <p className="lesson-library__notice" role="alert">{previewError}</p>}
          {cards.length > 0 ? (
            <ul className="lesson-library__cards">
              {cards.map(({ id, title, detail, lesson }) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={title}
                    aria-pressed={preview?.id === id}
                    onClick={(event) => {
                      lastCard.current = event.currentTarget;
                      setOpenError(undefined);
                      if (lesson) {
                        setPreviewError(undefined);
                        setPreview(previewBuiltin(lesson));
                      } else {
                        previewSaved(id);
                      }
                    }}
                  >
                    <span className="lesson-library__card-title">{title}</span>
                    <span className="lesson-library__card-detail">{detail}</span>
                    <span className="lesson-library__card-arrow" aria-hidden="true">→</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : collection === 'saved' && !listing.error && !listing.unreadable ? (
            <p className="lesson-library__empty">Именованные уроки, сохранённые на этом устройстве, появятся здесь.</p>
          ) : null}
        </div>
        <section className="lesson-library__preview" aria-label="Предпросмотр урока">
          {preview ? (
            <>
              <button className="lesson-library__back" type="button" onClick={() => { setPreview(undefined); setOpenError(undefined); }}>
                <span aria-hidden="true">←</span> Назад к списку
              </button>
              <p className="lesson-library__preview-topic">{environmentLabels[preview.doc.lesson.scene.environment]}</p>
              <h3 ref={previewHeading} tabIndex={-1}>{preview.doc.lesson.title}</h3>
              <p className="lesson-library__statement">
                {preview.doc.statementOverride ?? generateStatement(preview.doc.lesson)}
              </p>
              {preview.doc.notes.length > 0 && (
                <p className="lesson-library__preview-notes">
                  {preview.doc.notes.length} {noteLabels[plural.select(preview.doc.notes.length)]}
                </p>
              )}
              {openError && <p className="lesson-library__notice" role="alert">{openError}</p>}
              <button
                className="lesson-library__open"
                type="button"
                onClick={() => openPreview(preview.doc)}
              >
                Открыть урок <span aria-hidden="true">→</span>
              </button>
              {collection === 'built-in' && (
                <div className="lesson-library__link">
                  <p>По ссылке открывается готовый оригинал урока.</p>
                  <LinkField
                    key={preview.id}
                    url={lessonLinkUrl('lesson', preview.id, window.location.origin)}
                    label="Ссылка на готовый урок"
                  />
                </div>
              )}
            </>
          ) : (
            <p className="lesson-library__empty">Выберите урок, чтобы прочитать условие.</p>
          )}
        </section>
      </div>
    </dialog>
  );
}
