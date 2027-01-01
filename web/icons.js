// Original inline UI glyphs. No fonts or CDN requests.
const glyphs = {
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 link:'M9 15l6-6M10 6l2.5-2.5a5.66 5.66 0 018 8L18 14M6 10l-2.5 2.5a5.66 5.66 0 008 8L14 18',
 map:'M3 4h6v5H3zM15 15h6v5h-6zM3 15h6v5H3zM15 4h6v5h-6zM9 6.5h6M9 17.5h6M6 9v6',
 help:'M22 12a10 10 0 11-20 0 10 10 0 0120 0M9 9a3 3 0 116 0c0 2.5-3 2.5-3 5M12 17v.1',
 plus:'M12 5v14M5 12h14',
 x:'M6 6l12 12M6 18L18 6',
 doc:'M6 2.5h8l5 5V20q0 1.5-1.5 1.5h-12Q4 21.5 4 20V4q0-1.5 2-1.5zM14 3v5h5M8 12h7M8 16h5',
 sheet:'M5 3h14a1 1 0 011 1v16a1 1 0 01-1 1H5a1 1 0 01-1-1V4a1 1 0 011-1M4 9h16M4 15h16M10 9v12',
 stack:'M12 3L2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
 alert:'M12 3a9 9 0 100 18 9 9 0 100-18M12 8v5M12 16v.1',
 flag:'M12 4a1.45 1.45 0 00-1.3.8L2 19a1.4 1.4 0 001.3 2h17.4a1.4 1.4 0 001.3-2L13.3 4.8A1.45 1.45 0 0012 4zM12 10v4M12 17v.1',
 wait:'M21 12a9 9 0 11-18 0 9 9 0 0118 0M12 7v5l3 2',
 done:'M21.5 11a9.5 9.5 0 11-5-7.4M8 11.5l4 4L21 5',
 file:'M3 5v15h18V8H11L9 5H3ZM3 10h18M12 13v4m-2-2h4',
 out:'M12 3v12M7 10l5 5 5-5M3 15v5q0 1 1 1h16q1 0 1-1v-5',
 up:'M12 16V3M7 8l5-5 5 5M3 15v5q0 1 1 1h16q1 0 1-1v-5',
 search:'M18 10.5a7.5 7.5 0 11-15 0 7.5 7.5 0 0115 0M16 16l5 5',
 left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',down:'M6 9l6 6 6-6',
 check:'M4 12l5 5L20 6',back:'M20 11a8 8 0 11-4-6M20 3v6h-6',
 arrow:'M4 12h16M14 6l6 6-6 6',
 pen:'M14 5l5 5M4 16L17 3a1.4 1.4 0 012 0l2 2a1.4 1.4 0 010 2L8 20l-5 1z',
 eye:'M2 12Q12-4 22 12Q12 28 2 12M15 12a3 3 0 11-6 0 3 3 0 016 0',
 note:'M20 15l-6 6H4V3h16zM14 21v-6h6M8 8h8M8 12h4',
 clip:'M20 11l-8 8a6 6 0 11-8-8l8-8a4 4 0 016 6l-8 8a2 2 0 11-3-3l8-8',
 book:'M12 6C9 4 5 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-3-1-7-1-10 1v14',
 filter:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 11-4 0 2 2 0 014 0M17 17a2 2 0 11-4 0 2 2 0 014 0',
 copy:'M8 8h12v13H8zM4 16H3V3h12v1',
 shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6'
};
function icon(name,size=17) {
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+glyphs[name]+'"/></svg>';
}
