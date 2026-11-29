import { GivenMotionFigures } from '../graphAuthoring/GivenMotionFigures';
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
          {statement.mode === 'linked' && <><span>Связано с настройками.</span>{' '}</>}
          Авторское условие может отличаться от настроек сцены.
          {statement.missing > 0 && ' Требует исправления (' + statement.missing + ').'}
        </p>
      )}
      <p className={className}>{statement.text}</p>
      <GivenMotionFigures lesson={subject.lesson} />
    </>
  );
}
