/** Matches the CSS breakpoint where the sidebar overlays the map instead of sitting beside it. */
export const isNarrow = () => matchMedia('(max-width: 720px)').matches;
