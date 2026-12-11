const strokes = {
  brand: '<path d="M8 3h7l4 4v13H8zM15 3v5h4M10.5 12h6M10.5 16h4M6 6H4v16h12"/>',
  book: '<path d="M5 4h14v16H6a2 2 0 0 1-2-2V6a2 2 0 0 1 1-2Zm0 13h14M8 8h7"/>',
  sidebar: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 5v14"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4m-9 5h6m-6 4h5"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
  print: '<path d="M7 8V3h10v5M7 17H4V9h16v8h-3M7 13h10v8H7zM16 11h1"/>',
  sliders: '<path d="M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4"/>',
  edit: '<path d="m14 5 5 5M5 19l1-5L16 4a2 2 0 0 1 3 3L9 18zm0 0h14"/>',
  pencil: '<path d="m14 5 5 5M5 19l1-5L16 4a2 2 0 0 1 3 3L9 18z"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  school: '<path d="m3 9 9-5 9 5v2H3zm0 11h18M6 12v5m4-5v5m4-5v5m4-5v5"/>',
  moon: '<path d="M20 15a8.6 8.6 0 0 1-11-11 8.6 8.6 0 1 0 11 11Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
  text: '<path d="M5 5h14m-7 0v14m-3 0h6M5 5v3m14-3v3"/>',
  figure: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 17 4-4 3 3 4-5 5 6"/>',
  formula: '<path d="M18 5H8l5 7-5 7h10m0-14v2m0 10v2"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 10v10m6-10v10"/>',
  section: '<path d="M5 5h14M5 12h10M5 19h8M3 4v16"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  flask: '<path d="M9 3h6m-5 0v6l-6 9a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-9V3M7 15h10"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
};

export function icon(name, size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${strokes[name] || strokes.file}</svg>`;
}
