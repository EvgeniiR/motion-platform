import { tr } from '../i18n/messages';
import { GivenMotionFigures } from '../graphAuthoring/GivenMotionFigures';
import { displayLesson } from '../content/builtinLocale';
import { resolveStatement } from '../content/statementBindings';

interface StatementPreviewProps {
  subject: Parameters<typeof resolveStatement>[0];
  className?: string;
  showAuthoredNotice?: boolean;
}

export default function StatementPreview({ subject, className, showAuthoredNotice = true }: StatementPreviewProps) {
  const statement = resolveStatement(subject);
  return (
    <>
      {(statement.missing > 0 || (showAuthoredNotice && statement.mode !== 'automatic')) && (
        <p className="lesson-statement-indicator" data-missing={statement.missing > 0}>
          {statement.mode === 'linked' && <><span>{tr('Связано с настройками.', 'Linked to scene settings.')}</span>{' '}</>}
          {tr('Авторское условие может отличаться от настроек сцены.', 'The authored problem may differ from the scene settings.')}
          {statement.missing > 0 && tr(' Требует исправления ({{0}}).', ' Unresolved references ({{0}}).', statement.missing)}
        </p>
      )}
      <p className={className}>{statement.text}</p>
      <GivenMotionFigures lesson={displayLesson(subject.lesson)} />
    </>
  );
}
