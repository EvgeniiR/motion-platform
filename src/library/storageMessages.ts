import { tr } from '../i18n/messages';
import { LessonStorageError } from './storage';

const messages: Record<LessonStorageError['issue'], readonly [string, string]> = {
  unavailable: [
    'Хранилище браузера недоступно. Проверьте настройки браузера.',
    'Browser storage is unavailable. Check your browser settings.',
  ],
  full: [
    'На устройстве закончилось место для сохранения уроков.',
    'This device ran out of space for saving lessons.',
  ],
  'invalid-document': ['Проверьте данные урока перед сохранением.', 'Check the lesson data before saving.'],
  'unreadable-draft': [
    'Эта версия приложения не может прочитать черновик. Его данные сохранены на устройстве.',
    'This version of the app can’t read the draft. Its data is still saved on this device.',
  ],
  'unreadable-lesson': [
    'Эта версия приложения не может прочитать сохранённый урок.',
    'This version of the app can’t read the saved lesson.',
  ],
  'account-workspace-ended': [
    'Работа с этим аккаунтом на устройстве завершена. Войдите в аккаунт, чтобы продолжить.',
    'The account session on this device ended. Sign in to continue.',
  ],
  'draft-changed': [
    'Черновик на устройстве изменился в другой вкладке. Сохраните отдельную копию урока из этой вкладки.',
    'The draft on this device changed in another tab. Save a separate copy of the lesson from this tab.',
  ],
};

export function storageErrorMessage(error: unknown): string {
  return error instanceof LessonStorageError
    ? tr(...messages[error.issue]) : tr('Не удалось сохранить или открыть урок на устройстве.', 'Couldn’t save or open the lesson on this device.');
}
