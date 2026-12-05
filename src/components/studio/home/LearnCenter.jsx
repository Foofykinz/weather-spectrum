import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Search, Play, Compass, Keyboard, RotateCcw } from 'lucide-react';
import { Btn } from '../ui';
import { resetHints } from '../ui';

// Studio's learning center (docs/studio-creative-experience-plan.md, M3): short lessons you
// can come back to, each with a "Try it" that opens the right starting point, the hands-on
// intro, the editor tour and a searchable list of keyboard shortcuts (the ones Studio has:
// composition/editor.js, the element menu, forecast/editor.js TOOLS, InlineText).

export const LESSONS = [
  { id: 'first', title: 'Make your first graphic', level: 'Start here', steps: ['Pick a template from the home screen or the Library.', 'It fills with real data. Change the words in the panel on the right.', 'Pick a shape (portrait, square, vertical, landscape), then Export.'], recipe: { template: 'bAlerts' } },
  { id: 'warning', title: 'Create a warning post', level: 'Start here', steps: ['Open Warning on radar (or click a warning on the Radar page and choose "Make a graphic in Studio").', 'Pick the warning in Data if it isn’t already picked.', 'Your brand kit applies itself; Export saves the image.'], recipe: { template: 'bRadar' } },
  { id: 'fulldesign', title: 'Customize an entire layout', level: 'Design', steps: ['On a graphic, press "Edit full design" in the panel on the right.', 'Every part (header, map, legend, facts, credit) becomes an element you can move, resize and restyle.', 'Your weather information stays connected. Undo puts the template back.'], recipe: { template: 'pSevere' } },
  { id: 'elements', title: 'Add and edit elements', level: 'Design', steps: ['Library > Elements: text, shapes, arrows, broadcast pieces, data cards, weather values, maps and charts.', 'Click one: it lands on the canvas selected, with its settings on the right.', 'Drag to move, pull handles to resize, the round handle rotates. Right-click for more.'], recipe: { template: 'sBlank', format: '4x5' } },
  { id: 'maps', title: 'Work with maps', level: 'Design', steps: ['Add a map (Elements > Maps), or two side by side, four, or a region with a local inset.', 'Double-click a map (or "Move the map") to edit its view: dragging then moves the geography, not the box. Done leaves that mode.', 'In the map’s settings: region, basemap, labels, roads and official layers with their own opacity.'], recipe: { template: 'sBlank', format: '16x9' } },
  { id: 'forecast', title: 'Create an independent forecast', level: 'Forecasts', steps: ['Open a forecast type (severe outlook, snowfall, temperatures...) or the blank map.', 'Pick a drawing tool above the map and draw; categories color your areas and the legend builds itself.', 'Set the issue and valid times. The image always says "Independent forecast".'], recipe: { template: 'fSevere' } },
  { id: 'stats', title: 'Explore historical statistics', level: 'Data', steps: ['Ask a question from the home screen, or pick a Statistics template.', 'Change the year, state or event in Data: your own elements and edits stay.', 'Charts only offer forms that fit the numbers; every piece names its source and period.'], recipe: { template: 'sMonths' } },
  { id: 'brand', title: 'Build a brand kit', level: 'Brand', steps: ['Brand kit (right panel) > New kit.', 'Add your logo, colors and font, and a handle if you like.', 'Pick the kit: it brands this piece and the next ones. "Apply my brand" puts it on selected elements.'], recipe: { studio: 'graphics', open: 'brand' } },
  { id: 'designs', title: 'Create reusable designs', level: 'Brand', steps: ['Make a layout you like, then "Save layout as my design".', 'Select one element or a group and save it as a component.', 'Both appear in Elements > Yours. Their data comes fresh each time: nothing expired is carried over.'], recipe: { studio: 'graphics', open: 'designs' } },
  { id: 'reel', title: 'Produce your first Reel', level: 'Video', steps: ['Open a video template in the vertical shape (9:16).', 'Scenes, the script and captions are ready; Play previews it.', '"Safe zone" shows what app buttons cover (a guide only, never in the video). Export saves the video.'], recipe: { template: 'top3', format: '9x16' } },
  { id: 'footage', title: 'Add your footage', level: 'Video', steps: ['Scenes > add a clip: your footage becomes a scene of its own.', 'Or Elements > Clip to put it on top of a scene as an overlay.', 'Files stay in this browser (Media lists them).'], recipe: { template: 'onthisday', format: '9x16' } },
  { id: 'captions', title: 'Edit captions', level: 'Video', steps: ['Captions come from the script (not from speech recognition).', 'Edit a caption’s words or drag its block in the timeline to retime it. Edited captions are marked as yours.', 'Save them as SRT or VTT files, or burn them into the video.'], recipe: { template: 'top3' } },
  { id: 'animate', title: 'Animate elements', level: 'Video', steps: ['Select an element in a video: Motion has entrances and exits with a preview.', 'Pick one; its timing follows the scene.', 'Maps can move their camera from one view to another.'], recipe: { template: 'onthisday' } },
  { id: 'keys', title: 'Work with keyframes', level: 'Video', steps: ['Move the playhead to a moment, then change a selected element’s position, size or opacity: it becomes a key.', 'Keys appear in the element’s Motion section; each can be removed.', 'For a map, a key holds its view, for camera moves.'], recipe: { template: 'onthisday' } },
  { id: 'export', title: 'Export for every platform', level: 'Export', steps: ['Pick a shape: portrait post, square, vertical (stories, Reels) or landscape.', 'Each shape keeps its own layout. "This graphic in every shape" saves all four at once.', 'PNG, JPEG or transparent PNG for images; videos say which file type this browser can make.'], recipe: { template: 'pSevere' } },
];

export const SHORTCUTS = [
  ['Undo', 'Ctrl+Z'],
  ['Redo', 'Ctrl+Shift+Z or Ctrl+Y'],
  ['Select several', 'Shift+click, or drag on an empty spot'],
  ['Select inside a group', 'Ctrl+click'],
  ['Move without snapping', 'Hold Alt while dragging'],
  ['Nudge', 'Arrow keys (Shift: 10 px)'],
  ['Duplicate', 'Ctrl+D'],
  ['Copy, cut, paste', 'Ctrl+C, Ctrl+X, Ctrl+V'],
  ['Delete', 'Delete or Backspace'],
  ['Group / ungroup', 'Ctrl+G / Ctrl+Shift+G'],
  ['Bring forward / to front', 'Ctrl+] / Ctrl+Shift+]'],
  ['Send backward / to back', 'Ctrl+[ / Ctrl+Shift+['],
  ['Keep proportions while resizing a shape', 'Shift (pictures keep them unless Shift)'],
  ['Rotate freely', 'Shift while rotating (otherwise 15° steps)'],
  ['Edit text on the canvas', 'Double-click a text'],
  ['New line while typing / finish / cancel', 'Enter / Ctrl+Enter / Esc'],
  ['Edit a map’s view', 'Double-click the map; Esc or Done to leave'],
  ['Zoom the canvas', 'Ctrl+scroll'],
  ['Pan the canvas', 'Space+drag'],
  ['Forecast: select and edit', 'V'],
  ['Forecast: move the map', 'H'],
  ['Forecast: area / freehand area / contour', 'P / F / C'],
  ['Forecast: line / freehand line / arrow', 'L / D / A'],
  ['Forecast: circle / point / label', 'O / M / T'],
  ['Forecast: remove a point', 'Alt+click the point, or Delete'],
  ['Close a dialog or menu', 'Esc'],
];

export default function LearnCenter({ lesson = null, onClose, onTour, onIntro, onStart }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(lesson);
  const box = useRef(null);
  useEffect(() => {
    box.current?.querySelector('input')?.focus();
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const needle = q.trim().toLowerCase();
  const lessons = useMemo(() => LESSONS.filter((l) => !needle || `${l.title} ${l.level} ${l.steps.join(' ')}`.toLowerCase().includes(needle)), [needle]);
  const keys = useMemo(() => SHORTCUTS.filter(([a, k]) => !needle || `${a} ${k}`.toLowerCase().includes(needle)), [needle]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-label="Learn Studio" className="flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-slate-950 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
          <h2 className="flex-1 text-lg font-bold text-white">Learn Studio</h2>
          <button type="button" onClick={onClose} className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-4 py-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <Btn variant="primary" onClick={onIntro} className="justify-start">
              <Play className="h-4 w-4" aria-hidden="true" />
              The hands-on intro (about a minute)
            </Btn>
            <Btn onClick={onTour} className="justify-start">
              <Compass className="h-4 w-4" aria-hidden="true" />
              A tour of the editor
            </Btn>
          </div>
          <label className="relative block">
            <span className="sr-only">Search lessons and shortcuts</span>
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lessons and shortcuts" className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-8 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none" />
          </label>
          <section aria-labelledby="learn-lessons">
            <h3 id="learn-lessons" className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              Lessons
            </h3>
            {!lessons.length && <p className="text-sm text-slate-400">No lessons match “{q}”.</p>}
            <ul className="space-y-1.5">
              {lessons.map((l) => (
                <li key={l.id} className="rounded-lg border border-slate-800 bg-slate-900/50">
                  <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left" onClick={() => setOpen(open === l.id ? null : l.id)} aria-expanded={open === l.id}>
                    <span className="flex-1 text-sm font-semibold text-white">{l.title}</span>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{l.level}</span>
                  </button>
                  {open === l.id && (
                    <div className="space-y-2 px-3 pb-3">
                      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-300">
                        {l.steps.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ol>
                      {l.recipe && (
                        <Btn size="sm" variant="accent" onClick={() => onStart(l.recipe)}>
                          Try it
                        </Btn>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="learn-keys">
            <h3 id="learn-keys" className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
              Keyboard shortcuts
            </h3>
            {!keys.length && <p className="text-sm text-slate-400">No shortcuts match “{q}”.</p>}
            <table className="w-full text-sm">
              <tbody>
                {keys.map(([a, k]) => (
                  <tr key={a} className="border-b border-slate-800/70">
                    <td className="py-1.5 pr-3 text-slate-300">{a}</td>
                    <td className="py-1.5 text-right">
                      <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">{k}</kbd>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-[11px] text-slate-500">On a Mac, Cmd works wherever Ctrl is shown.</p>
          </section>
          <Btn variant="quiet" size="sm" onClick={resetHints}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Show the one-time tips again
          </Btn>
        </div>
      </div>
    </div>
  );
}
