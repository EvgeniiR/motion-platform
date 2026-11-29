import { LessonStorageError } from './storage';

const messages: Record<LessonStorageError['issue'], string> = {
  unavailable: 'Хранилище браузера недоступно. Проверьте настройки браузера.',
  full: 'На устройстве закончилось место для сохранения уроков.',
  'invalid-document': 'Проверьте данные урока перед сохранением.',
  'unreadable-draft': 'Эта версия приложения не может прочитать черновик. Его данные сохранены на устройстве.',
  'unreadable-lesson': 'Эта версия приложения не может прочитать сохранённый урок.',
  'account-workspace-ended': 'Работа с этим аккаунтом на устройстве завершена. Войдите в аккаунт, чтобы продолжить.',
  'draft-changed': 'Черновик на устройстве изменился в другой вкладке. Сохраните текущий урок отдельной копией.',
};

export function storageErrorMessage(error: unknown): string {
  return error instanceof LessonStorageError ? messages[error.issue] : 'Ошибка хранилища уроков.';
}
