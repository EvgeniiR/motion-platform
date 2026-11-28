const paths = {
  play: 'M8 5.5 18 12 8 18.5Z',
  reverse: 'M16 5.5 6 12l10 6.5Z',
  pause: 'M8 5v14m8-14v14',
  back: 'M6 6v12m12-12-9 6 9 6Z',
  next: 'M18 6v12M6 6l9 6-9 6Z',
  adjust: 'M3 7h6m4 0h8M3 17h10m4 0h4M9 4v6m7 4v6',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2',
  down: 'm7 10 5 5 5-5',
}
export function Glyph({name}: {name: keyof typeof paths}) {
  return <svg className="mt-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={paths[name]} fill={['play','reverse','back','next'].includes(name) ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth={name === 'pause' ? 3 : 1.65} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}
