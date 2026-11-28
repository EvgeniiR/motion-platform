// Keep the author's hue on graphs, markers and schematic figures. Lightness
// limits follow the background through CSS, including when the theme changes.
export function seriesColor(authoredColor: string): string {
  return `oklch(from ${authoredColor} clamp(var(--series-lightness-min), l, var(--series-lightness-max)) c h / 1)`;
}
