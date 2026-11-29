import { catalogDifficultyLevels } from '../content/catalogDifficulty';

export default function ReadyTaskLevel({ level }: { level: (typeof catalogDifficultyLevels)[number] }) {
  const rank = catalogDifficultyLevels.indexOf(level);
  return <span className="lesson-library__level">
    <span className="lesson-library__level-bars" aria-hidden="true">
      {catalogDifficultyLevels.map(({ id }, index) =>
        <span key={id} data-filled={index <= rank} />)}
    </span>
    {level.label}
  </span>;
}
