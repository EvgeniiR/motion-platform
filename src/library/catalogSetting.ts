import { environmentLabels } from '../app/labels';
import type { BankSetting } from '../content/taskbookMetadata';
import { tr } from '../i18n/messages';

export function catalogSettingLabel(setting: BankSetting): string {
  if (setting === 'sea') return tr('Море', 'Sea');
  if (setting === 'sea-air') return tr('Море и воздух', 'Sea and air');
  if (setting === 'work') return tr('Работа', 'Work');
  if (setting === 'tank') return tr('Ёмкости', 'Tanks and containers');
  return environmentLabels[setting];
}
