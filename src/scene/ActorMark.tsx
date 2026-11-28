// This silhouette also identifies the participant in the HTML scene legend.
export function ActorMark({ index, radius = 4 }: { index: number; radius?: number }) {
  if (index % 3 === 0) return <circle r={radius}/>;
  if (index % 3 === 1) return <path d={`M0 ${-radius-1}l${radius+1} ${radius+1}l${-radius-1} ${radius+1}l${-radius-1} ${-radius-1}Z`}/>;
  return <rect x={-radius} y={-radius} width={radius*2} height={radius*2} rx="1"/>;
}
