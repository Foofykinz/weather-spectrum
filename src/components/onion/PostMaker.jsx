import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createOnionData } from '../../studio/onion/data';
import { createOnionMap } from '../../studio/onion/map';
import { drawPost, loadLetters } from '../../studio/onion/draw';
import { createPictures, KEEP } from '../../studio/onion/pictures';
import { KINDS, SHAPES, YELLOW, newPost, writePost, spcLines, nhcLine, captionOf, newId, viewOf, unitOf, dayKey } from '../../studio/onion/model';
import { readDraft, keepDraft, prefs } from '../../studio/onion/draft';
import { frameToWorld, worldToLonLat, lonLatToWorld } from '../../studio/projection.js';
import { saveFile, savedMessage, shareToSave, isPhone } from '../../utils/saveFile';

// Makes one post (docs/onion-command-center.md): it opens already written from today's weather, and
// everything on it can be dragged or retyped. Phone: the picture on top, three tabs under it.
// Computer: the picture on the left, everything beside it.

const btn = 'inline-flex min-h-[44px] items-center justify-center rounded-lg border-2 px-3.5 text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-40';
const plainBtn = `${btn} border-slate-600 bg-slate-900 text-white hover:border-slate-400`;
const mainBtn = `${btn} border-[#fdf100] bg-[#fdf100] text-slate-950 hover:bg-white hover:border-white`;
const pick = (on) => `${btn} ${on ? 'border-[#fdf100] bg-[#fdf100]/10 text-[#fdf100]' : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'}`;
const Head = ({ children }) => <h3 className="text-base font-bold text-white">{children}</h3>;
const SPC = [[null, 'Off'], ['torn', 'Tornado'], ['wind', 'Wind'], ['hail', 'Hail'], ['cat', 'Risk levels'], ['prob', 'Any severe']];
const BOXES = [YELLOW, '#ff2020', '#ff9500', '#1d4ed8', '#111111', '#ffffff'];
const INKS = ['#ffffff', '#111111', '#fdf100', '#ff2020', '#38bdf8'];
const ARROWS = ['#ff0000', '#ffffff', '#fdf100', '#ff9500', '#111111', '#38bdf8'];
const COLORS = ['#ff38f5', '#ff2020', '#19f04b', '#ffffff', '#38bdf8', '#ffa200'];
const ROLE = { headline: 'Headline', callout: 'Yellow box', label: 'Color label', extra: 'Yellow box' };
// A few colors to tap, and any other one.
function Colors({ label, options, value, onPick }) {
  const own = !options.includes(value);
  return (
    <div>
      <p className="text-sm text-slate-300">{label}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2" role="group" aria-label={label}>
        {options.map((c) => (
          <button key={c} type="button" onClick={() => onPick(c)} aria-label={`${label} ${c}`} aria-pressed={value === c} className={`h-10 w-10 rounded-full border-4 ${value === c ? 'border-sky-400' : 'border-slate-700'}`} style={{ background: c }} />
        ))}
        <label className={`flex h-10 cursor-pointer items-center gap-2 rounded-full border-2 px-3 text-xs font-bold text-white focus-within:outline focus-within:outline-2 ${own ? 'border-sky-400' : 'border-slate-600'}`}>
          Any color
          <input type="color" value={value} onChange={(e) => onPick(e.target.value, true)} className="h-6 w-6 cursor-pointer bg-transparent" />
        </label>
      </div>
    </div>
  );
}
// (A log scale: as far to half as to double.)
function Slide({ label, lo, hi, value, onSlide }) {
  return (
    <label className="flex items-center gap-3 text-sm text-slate-300">
      <span className="w-20 shrink-0">{label}</span>
      <input type="range" aria-label={label} className="h-9 min-w-0 flex-1 accent-[#fdf100]" min={Math.log(lo)} max={Math.log(hi)} step="0.01" value={Math.log(value)} onChange={(e) => onSlide(Math.exp(+e.target.value))} />
    </label>
  );
}
function More({ name, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button type="button" aria-expanded={open} aria-label={`${open ? 'Less' : 'More'} for ${name}`} data-onion-more onClick={() => setOpen(!open)} className="min-h-[40px] pr-4 text-sm font-semibold text-[#fdf100] underline underline-offset-4">
        {open ? 'Less' : 'More'}
      </button>
      {open && <div className="mt-2 space-y-3">{children}</div>}
    </div>
  );
}
// Which days SPC issues each for.
const daysFor = (spc) => (spc === 'cat' ? [1, 2, 3] : spc === 'prob' ? [3] : [1, 2]);

function useHistory(first) {
  const [post, setPost] = useState(first);
  const now = useRef(first);
  const past = useRef([]);
  const last = useRef({ tag: null, at: 0 });
  // tag: changes with the same tag close together (typing, one drag) undo as one.
  const change = useCallback((next, tag = null) => {
    const p = typeof next === 'function' ? next(now.current) : next;
    if (p === now.current) return;
    const t = Date.now();
    if (!tag || tag !== last.current.tag || t - last.current.at > 1200) past.current = [...past.current.slice(-59), now.current];
    last.current = { tag, at: t };
    now.current = p;
    setPost(p);
  }, []);
  // Not a step to undo (the first words, written once the weather is in).
  const settle = useCallback((p) => {
    now.current = p;
    setPost(p);
  }, []);
  const undo = useCallback(() => {
    if (!past.current.length) return;
    now.current = past.current.pop();
    last.current = { tag: null, at: 0 };
    setPost(now.current);
  }, []);
  return { post, now, change, settle, undo, canUndo: past.current.length > 0 };
}

export default function PostMaker({ start, onClose }) {
  const [opened] = useState(() => {
    const d = start.resume ? readDraft() : null;
    return d ? { post: d.post, at: d.at } : { post: newPost(start.kind || 'tornado', prefs()), at: null };
  });
  const H = useHistory(opened.post);
  const { post, change, settle } = H;
  const [sel, setSel] = useState(null); // { type: 'text' | 'arrow' | 'circle', id }
  const [tab, setTab] = useState('words');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [letters, setLetters] = useState(null);
  const [tick, setTick] = useState(0); // the weather or the map changed
  const [stale, setStale] = useState(() => opened.at && dayKey(new Date(opened.at)) !== dayKey(new Date()));
  const canvas = useRef(null);
  const root = useRef(null);
  const shown = useRef(null); // the layout on screen (drawPost)
  const [layout, setLayout] = useState(null);
  const size = SHAPES[post.shape];

  // The weather and the map belong to this maker: made here, let go here.
  const tools = useRef(null);
  const dataVersion = useRef(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    const data = createOnionData(() => {
      dataVersion.current += 1;
      bump();
    });
    const map = createOnionMap(bump);
    const pictures = createPictures(bump);
    tools.current = { data, map, pictures };
    loadLetters().then((ok) => {
      setLetters(ok);
      bump();
    });
    bump();
    return () => {
      data.dispose();
      map.dispose();
      pictures.dispose();
      tools.current = null;
    };
  }, []);
  // The page behind stays still, and hears none of these keys (the editor has its own shortcuts).
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    root.current?.focus();
    const el = root.current;
    const keep = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/^(TEXTAREA|INPUT)$/.test(e.target.tagName)) {
        e.preventDefault();
        H.undo();
      }
      e.stopPropagation();
    };
    el?.addEventListener('keydown', keep);
    return () => {
      document.body.style.overflow = before;
      el?.removeEventListener('keydown', keep);
    };
  }, [H.undo]);

  const scene = useMemo(() => tools.current?.data.scene(post) || null, [tick, post.map, post.kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const settled = !!scene && !scene.loading.length;

  // The first words, once the weather is in (or known not to be). Rewritten when another product or
  // day is chosen, until Alex changes something by hand.
  const written = useRef(post.written ? JSON.stringify(post.map) : null);
  useEffect(() => {
    if (!settled || letters === null) return;
    const key = JSON.stringify(post.map);
    if (written.current === key || (post.written && post.mine)) return;
    written.current = key;
    settle(writePost(H.now.current, scene));
  }, [settled, letters, scene, post, settle, H.now]);

  // Draw.
  useEffect(() => {
    if (!tools.current || !scene || letters === null || !canvas.current) return;
    const c = canvas.current;
    if (c.width !== size.w || c.height !== size.h) {
      c.width = size.w;
      c.height = size.h;
    }
    const L = drawPost(c.getContext('2d'), tools.current.map, post, scene, dataVersion.current, tools.current.pictures.get);
    shown.current = L;
    setLayout(L);
  }, [post, scene, size, letters, tick]);

  // Kept as he works.
  useEffect(() => {
    if (!post.written) return undefined;
    const t = setTimeout(() => keepDraft(post), 500);
    return () => clearTimeout(t);
  }, [post]);
  const close = () => {
    if (H.now.current.written) keepDraft(H.now.current);
    onClose();
  };

  // ---------- changes
  const setMap = (patch) => change((p) => ({ ...p, map: { ...p.map, ...patch } }));
  const setText = (id, patch, tag) => change((p) => ({ ...p, mine: true, texts: p.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), tag);
  const addText = (more) => {
    const t = { id: newId('t'), role: 'extra', text: 'TYPE HERE', box: true, color: null, size: 1, x: 0.5, y: 0.6, ...more };
    change((p) => ({ ...p, mine: true, texts: [...p.texts, t] }));
    setSel({ type: 'text', id: t.id });
  };
  const middleAt = (fx, fy) => {
    const L = shown.current;
    return worldToLonLat(frameToWorld([L.size.w * fx, L.size.h * fy], L.cam, { x: 0, y: 0, w: L.size.w, h: L.size.h }));
  };
  const addArrow = () => {
    const a = { id: newId('a'), text: null, from: [0.3, 0.75], to: middleAt(0.5, 0.5) };
    change((p) => ({ ...p, mine: true, arrows: [...p.arrows, a] }));
    setSel({ type: 'arrow', id: a.id });
  };
  const addCircle = () => {
    const c = { id: newId('c'), at: middleAt(0.5, 0.55), rx: (size.w * 0.16) / shown.current.cam.k, ry: (size.w * 0.11) / shown.current.cam.k, tilt: 0, color: '#f2dc19' };
    change((p) => ({ ...p, mine: true, circles: [...p.circles, c] }));
    setSel({ type: 'circle', id: c.id });
  };
  const setCircle = (id, patch, tag) => change((p) => ({ ...p, mine: true, circles: p.circles.map((c) => (c.id === id ? { ...c, ...patch } : c)) }), tag);
  const setArrow = (id, patch, tag) => change((p) => ({ ...p, mine: true, arrows: p.arrows.map((a) => (a.id === id ? { ...a, ...patch } : a)) }), tag);
  const setImage = (id, patch, tag) => change((p) => ({ ...p, mine: true, images: p.images.map((m) => (m.id === id ? { ...m, ...patch } : m)) }), tag);
  const addImage = ({ id: pic, ratio }) => {
    // A logo's size, or the height of a third of the picture for a tall one.
    const w = Math.min(0.4, ((size.h / size.w) * ratio) / 3);
    const m = { id: newId('m'), pic, ratio, x: 0.5, y: 0.5, w, alpha: 1 };
    tools.current.pictures.use(pic);
    change((p) => ({ ...p, mine: true, images: [...p.images, m] }));
    setSel({ type: 'image', id: m.id });
  };
  const addFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMessage('');
    const { pictures } = tools.current;
    try {
      const pic = await pictures.add(file, H.now.current.images.map((m) => m.pic));
      if (tools.current?.pictures !== pictures) return; // closed meanwhile
      addImage(pic);
      if (!pic.kept) setMessage("This browser won't keep the picture, so save your post before you leave.");
    } catch (err) {
      setMessage(err.message || "That picture couldn't be opened.");
    }
  };
  const remove = (type, id) => {
    change((p) => ({
      ...p,
      mine: true,
      texts: type === 'text' ? p.texts.filter((t) => t.id !== id) : p.texts,
      arrows: p.arrows.filter((a) => !(type === 'arrow' && a.id === id) && !(type === 'text' && a.text === id && !a.from)),
      circles: type === 'circle' ? p.circles.filter((c) => c.id !== id) : p.circles,
      images: type === 'image' ? p.images.filter((m) => m.id !== id) : p.images,
    }));
    setSel(null);
  };
  const rewrite = () => {
    change((p) => ({ ...writePost(p, scene), mine: false }));
    written.current = JSON.stringify(H.now.current.map);
    setStale(false);
    setSel(null);
  };
  const zoomBy = (f, at = null, tag = 'zoom') => {
    const L = shown.current;
    if (!L) return;
    const M = { x: 0, y: 0, w: L.size.w, h: L.size.h };
    const p = at || [M.w / 2, M.h / 2];
    const k = Math.max(M.w / 170, Math.min(900, L.cam.k * f));
    const [wx, wy] = frameToWorld(p, L.cam, M);
    const cam = { k, cx: wx - (p[0] - M.w / 2) / k, cy: wy + (p[1] - M.h / 2) / k };
    change((q) => ({ ...q, view: viewOf(cam, L.size) }), tag);
  };

  // ---------- touching the picture: words, arrow ends and circles move; anywhere else moves the map
  const fingers = useRef(new Map());
  const drag = useRef(null);
  const frameAt = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * size.w, ((e.clientY - r.top) / r.height) * size.h];
  };
  const find = ([x, y]) => {
    const L = shown.current;
    if (!L) return null;
    const reach = (size.w / canvas.current.getBoundingClientRect().width) * 22; // a fingertip
    for (const a of [...L.arrows].reverse()) {
      if (Math.hypot(a.to[0] - x, a.to[1] - y) < reach) return { type: 'arrow', id: a.id, end: 'to' };
      if (sel?.id === a.id && Math.hypot(a.from[0] - x, a.from[1] - y) < reach) return { type: 'arrow', id: a.id, end: 'from' };
    }
    const order = [...L.texts].reverse();
    const t = order.find((q) => x > q.rect.x && x < q.rect.x + q.rect.w && y > q.rect.y && y < q.rect.y + q.rect.h);
    if (t) return { type: 'text', id: t.id, dx: t.rect.x + t.rect.w / 2 - x, dy: t.rect.y + t.rect.h / 2 - y };
    for (const a of L.arrows) {
      const [x0, y0] = a.from;
      const [x1, y1] = a.to;
      const f = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2)));
      if (Math.hypot(x0 + (x1 - x0) * f - x, y0 + (y1 - y0) * f - y) < reach) return { type: 'arrow', id: a.id, end: f < 0.5 ? 'from' : 'to', dx: (f < 0.5 ? x0 : x1) - x, dy: (f < 0.5 ? y0 : y1) - y };
    }
    const inBox = (r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
    for (const c of L.circles) if (((x - c.x) / c.px) ** 2 + ((y - c.y) / c.py) ** 2 < 1.15) return { type: 'circle', id: c.id, dx: c.x - x, dy: c.y - y };
    const m = [...L.images].reverse().find((q) => inBox(q.rect));
    if (m) return { type: 'image', id: m.id, dx: m.rect.x + m.rect.w / 2 - x, dy: m.rect.y + m.rect.h / 2 - y };
    return null;
  };
  const down = (e) => {
    if (!shown.current) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const at = frameAt(e);
    fingers.current.set(e.pointerId, at);
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()];
      drag.current = { type: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), tag: newId('g') };
      return;
    }
    const hit = find(at);
    setSel(hit ? { type: hit.type, id: hit.id } : null);
    drag.current = { ...(hit || { type: 'map', cam: shown.current.cam }), start: at, moved: false, tag: newId('g') };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d || !fingers.current.has(e.pointerId)) return;
    const at = frameAt(e);
    fingers.current.set(e.pointerId, at);
    const L = shown.current;
    const M = { x: 0, y: 0, w: L.size.w, h: L.size.h };
    if (d.type === 'pinch') {
      if (fingers.current.size < 2) return;
      const [a, b] = [...fingers.current.values()];
      const now = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (now > 10 && d.d > 10) zoomBy(now / d.d, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d.tag);
      d.d = now;
      return;
    }
    if (!d.moved && Math.hypot(at[0] - d.start[0], at[1] - d.start[1]) < 8) return;
    d.moved = true;
    const to = [at[0] + (d.dx || 0), at[1] + (d.dy || 0)];
    const inside = (v) => Math.max(0, Math.min(1, v));
    const land = () => worldToLonLat(frameToWorld(to, L.cam, M));
    if (d.type === 'map') {
      const cam = { ...d.cam, cx: d.cam.cx - (at[0] - d.start[0]) / d.cam.k, cy: d.cam.cy + (at[1] - d.start[1]) / d.cam.k };
      change((p) => ({ ...p, view: viewOf(cam, L.size) }), d.tag);
    } else if (d.type === 'text') setText(d.id, { x: inside(to[0] / M.w), y: inside(to[1] / M.h) }, d.tag);
    else if (d.type === 'image') setImage(d.id, { x: inside(to[0] / M.w), y: inside(to[1] / M.h) }, d.tag);
    else if (d.type === 'circle') setCircle(d.id, { at: land() }, d.tag);
    else change((p) => ({ ...p, mine: true, arrows: p.arrows.map((a) => (a.id === d.id ? { ...a, ...(d.end === 'to' ? { to: land(), exact: true } : { from: [inside(to[0] / M.w), inside(to[1] / M.h)] }) } : a)) }), d.tag);
  };
  const up = (e) => {
    fingers.current.delete(e.pointerId);
    drag.current = null; // (after a pinch, the finger still down doesn't throw the map)
  };
  // The wheel zooms at the pointer (not passive: the page mustn't scroll).
  const wheel = useRef(null);
  wheel.current = (e) => {
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY * 0.0015), frameAt(e), 'wheel');
  };
  useEffect(() => {
    const c = canvas.current;
    const on = (e) => wheel.current(e);
    c?.addEventListener('wheel', on, { passive: false });
    return () => c?.removeEventListener('wheel', on);
  }, []);

  // ---------- saving
  const mapState = tools.current?.map.state();
  const pics = post.images.map((m) => tools.current?.pictures.get(m.pic) ?? null);
  const waiting = pics.includes(null) || letters === null || !settled || !post.written || !layout || !!mapState?.loading;
  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const blob = await new Promise((res) => canvas.current.toBlob(res, 'image/png'));
      if (!blob) throw new Error("The picture couldn't be made. Try again.");
      const name = `${post.kind}-${new Date().toLocaleDateString('en-CA')}-${size.w}x${size.h}.png`;
      const file = new File([blob], name, { type: 'image/png' });
      if (shareToSave() && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          return;
        } catch (err) {
          if (err.name === 'AbortError') return; // closed without saving
        }
      }
      saveFile(blob, name);
      setMessage(savedMessage('Picture'));
    } catch (err) {
      setMessage(err.message || "The picture couldn't be saved. Try again.");
    } finally {
      setSaving(false);
    }
  };
  const copyWords = async () => {
    try {
      await navigator.clipboard.writeText(captionOf(post));
      setMessage('Words copied. Paste them into your post.');
    } catch {
      setMessage("The words couldn't be copied here.");
    }
  };

  // ---------- the controls
  const lines = useMemo(() => {
    if (!scene) return [];
    const out = [];
    if (scene.spc?.areas.length) out.push(...spcLines(scene.spc));
    if (scene.wind?.areas.length) out.push('DAMAGING WINDS\nPOSSIBLE');
    if (scene.nhc?.show) out.push(...scene.nhc.areas.map(nhcLine));
    return [...new Set(out)];
  }, [scene]);
  const shownIds = new Set((layout?.texts || []).map((t) => t.id));
  const alertList = scene?.alertEvents || [];
  const chosenOff = post.map.alerts.filter((ev) => !alertList.some((e) => e.event === ev));
  const u = unitOf(size);

  const wordsTab = (
    <section className="space-y-4" aria-label="Words" data-onion-panel="words">
      {post.texts.map((t) => (
        <div key={t.id} className={`rounded-lg border-2 p-3 ${sel?.id === t.id ? 'border-[#fdf100]' : 'border-slate-800'}`} data-onion-text={t.role}>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`w-${t.id}`} className="text-sm font-bold text-white">
              {t.box ? (t.role !== 'headline' && t.color && t.color !== YELLOW ? 'Box' : ROLE[t.role]) : 'Color label'}
            </label>
            <div className="flex items-center gap-1">
              <button type="button" className={`${plainBtn} !min-h-[36px] !px-3`} onClick={() => setText(t.id, { size: Math.max(0.4, t.size / 1.12) }, `s${t.id}`)} aria-label="Smaller">
                A−
              </button>
              <button type="button" className={`${plainBtn} !min-h-[36px] !px-3`} onClick={() => setText(t.id, { size: Math.min(4, t.size * 1.12) }, `s${t.id}`)} aria-label="Bigger">
                A+
              </button>
              <button type="button" className={`${plainBtn} !min-h-[36px] !px-3`} onClick={() => remove('text', t.id)}>
                Remove
              </button>
            </div>
          </div>
          <textarea
            id={`w-${t.id}`}
            value={t.text}
            rows={Math.max(1, t.text.split('\n').length)}
            onFocus={() => setSel({ type: 'text', id: t.id })}
            onChange={(e) => setText(t.id, { text: e.target.value }, `t${t.id}`)}
            className="mt-2 w-full resize-none rounded-md border-2 border-slate-700 bg-slate-950 px-3 py-2 text-base font-semibold text-white focus:border-[#fdf100] focus:outline-none"
          />
          {t.role === 'callout' && lines.length > 1 && sel?.id === t.id && (
            <div className="mt-2">
              <p className="text-xs text-slate-400">From today&apos;s outlook. Tap to use:</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {lines.map((l) => (
                  <button key={l} type="button" onClick={() => setText(t.id, { text: l })} className="rounded-md bg-slate-800 px-2.5 py-2 text-left text-xs font-bold text-white hover:bg-slate-700">
                    {l.replace('\n', ' ')}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!t.box && (
            <div className="mt-2 flex gap-2" role="group" aria-label="Color">
              {COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setText(t.id, { color: c })} aria-label={`Color ${c}`} aria-pressed={t.color === c} className={`h-9 w-9 rounded-full border-2 ${t.color === c ? 'border-white' : 'border-slate-700'}`} style={{ background: c }} />
              ))}
            </div>
          )}
          {t.box && (
            <More name={t.text.replace(/\n/g, ' ')}>
              <Colors label="Box color" options={BOXES} value={t.color || YELLOW} onPick={(c, live) => setText(t.id, { color: c }, live && `b${t.id}`)} />
              <Colors label="Letter color" options={INKS} value={t.ink || '#ffffff'} onPick={(c, live) => setText(t.id, { ink: c }, live && `i${t.id}`)} />
              <Slide label="Box width" lo={0.5} hi={4} value={t.wide || 1} onSlide={(wide) => setText(t.id, { wide }, `w${t.id}`)} />
              <Slide label="Box height" lo={0.5} hi={4} value={t.tall || 1} onSlide={(tall) => setText(t.id, { tall }, `h${t.id}`)} />
              <button type="button" className={`${plainBtn} !min-h-[40px]`} onClick={() => setText(t.id, { color: null, ink: null, wide: 1, tall: 1 })}>
                Back to your usual look
              </button>
            </More>
          )}
          {layout && !shownIds.has(t.id) && <p className="mt-2 text-xs text-amber-200">Not on the picture: its weather is outside this view. Move the map to bring it in.</p>}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {!post.texts.some((t) => t.role === 'headline') && (
          <button type="button" className={plainBtn} onClick={() => addText({ role: 'headline', x: null, y: null, text: 'YOUR HEADLINE' })}>
            Add headline
          </button>
        )}
        <button type="button" className={plainBtn} onClick={() => addText({})}>
          Add yellow box
        </button>
        <button type="button" className={plainBtn} onClick={() => addText({ box: false, color: COLORS[0], text: 'LABEL' })}>
          Add color label
        </button>
      </div>
      {post.mine && settled && (
        <button type="button" className="text-sm font-semibold text-[#fdf100] underline underline-offset-4" onClick={rewrite} data-onion-rewrite>
          Start the words over from today&apos;s weather
        </button>
      )}
    </section>
  );
  const arrowsTab = (
    <section className="space-y-4" aria-label="Arrows and circles" data-onion-panel="arrows">
      <p className="text-sm text-slate-300">Drag either end of an arrow on the picture. Drag a circle to move it.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={plainBtn} onClick={addArrow} disabled={!layout}>
          Add arrow
        </button>
        <button type="button" className={plainBtn} onClick={addCircle} disabled={!layout}>
          Add circle
        </button>
      </div>
      {post.arrows.map((a, i) => (
        <div key={a.id} data-onion-arrow className={`rounded-lg border-2 p-3 ${sel?.id === a.id ? 'border-[#fdf100]' : 'border-slate-800'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-white">Arrow {i + 1}</span>
            <div className="flex gap-1">
              <button type="button" className={`${plainBtn} !min-h-[36px] !px-3`} aria-pressed={sel?.id === a.id} aria-label={`Show arrow ${i + 1}`} onClick={() => setSel({ type: 'arrow', id: a.id })}>
                Show
              </button>
              <button type="button" className={`${plainBtn} !min-h-[36px] !px-3`} aria-label={`Remove arrow ${i + 1}`} onClick={() => remove('arrow', a.id)}>
                Remove
              </button>
            </div>
          </div>
          <More name={`arrow ${i + 1}`}>
            <Colors label="Arrow color" options={ARROWS} value={a.color || '#ff0000'} onPick={(c, live) => setArrow(a.id, { color: c }, live && `c${a.id}`)} />
            <Slide label="Thickness" lo={0.4} hi={3} value={a.thick || 1} onSlide={(thick) => setArrow(a.id, { thick }, `k${a.id}`)} />
            <button type="button" className={`${plainBtn} !min-h-[40px]`} onClick={() => setArrow(a.id, { color: null, thick: 1 })}>
              Back to your usual look
            </button>
          </More>
        </div>
      ))}
      {post.circles.map((c, i) => (
        <div key={c.id} className={`space-y-2 rounded-lg border-2 p-3 ${sel?.id === c.id ? 'border-[#fdf100]' : 'border-slate-800'}`}>
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white">Circle {i + 1}</span>
            <button type="button" className={`${plainBtn} !min-h-[36px]`} onClick={() => remove('circle', c.id)}>
              Remove
            </button>
          </div>
          {[
            ['Width', 'rx', 0.05, 30],
            ['Height', 'ry', 0.05, 30],
          ].map(([name, k, lo, hi]) => (
            <label key={k} className="flex items-center gap-3 text-sm text-slate-300">
              <span className="w-14">{name}</span>
              {/* (A log scale: the same slider for a county and an ocean.) */}
              <input type="range" className="h-8 min-w-0 flex-1 accent-[#fdf100]" min={Math.log(lo)} max={Math.log(hi)} step="0.02" value={Math.log(c[k])} onChange={(e) => setCircle(c.id, { [k]: Math.exp(+e.target.value) }, `${k}${c.id}`)} />
            </label>
          ))}
          <label className="flex items-center gap-3 text-sm text-slate-300">
            <span className="w-14">Tilt</span>
            <input type="range" className="h-8 min-w-0 flex-1 accent-[#fdf100]" min="-90" max="90" step="1" value={c.tilt} onChange={(e) => setCircle(c.id, { tilt: +e.target.value }, `t${c.id}`)} />
          </label>
          <div className="flex gap-2" role="group" aria-label="Circle color">
            {['#f2dc19', '#ff9500', '#ff2020', '#ffffff'].map((k) => (
              <button key={k} type="button" aria-label={`Color ${k}`} aria-pressed={c.color === k} onClick={() => setCircle(c.id, { color: k })} className={`h-9 w-9 rounded-full border-2 ${c.color === k ? 'border-white' : 'border-slate-700'}`} style={{ background: k }} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
  const kept = tools.current?.pictures.list() || [];
  const photosTab = (
    <section className="space-y-4" aria-label="Photos" data-onion-panel="photos">
      <p className="text-sm text-slate-300">Add your own photo or logo, then drag it into place. It sits over the map and under your boxes and arrows.</p>
      <label className={`${plainBtn} cursor-pointer focus-within:outline focus-within:outline-2`}>
        Add photo or logo
        <input type="file" accept="image/*" className="sr-only" onChange={addFile} data-onion-file />
      </label>
      {post.images.map((m, i) => (
        <div key={m.id} data-onion-image className={`space-y-2 rounded-lg border-2 p-3 ${sel?.id === m.id ? 'border-[#fdf100]' : 'border-slate-800'}`}>
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white">Picture {i + 1}</span>
            <button type="button" className={`${plainBtn} !min-h-[36px]`} aria-label={`Remove picture ${i + 1}`} onClick={() => remove('image', m.id)}>
              Remove
            </button>
          </div>
          <Slide label="Size" lo={0.04} hi={3} value={m.w} onSlide={(w) => setImage(m.id, { w }, `z${m.id}`)} />
          <Slide label="Solid" lo={0.1} hi={1} value={m.alpha} onSlide={(alpha) => setImage(m.id, { alpha: Math.min(1, alpha) }, `o${m.id}`)} />
        </div>
      ))}
      {kept.length > 0 && (
        <div className="space-y-2">
          <Head>Use one again</Head>
          <ul className="grid grid-cols-3 gap-2">
            {kept.map((p, i) => (
              <li key={p.id} className="space-y-1">
                <button type="button" aria-label={`Add saved picture ${i + 1}`} onClick={() => addImage(p)} className="block h-20 w-full overflow-hidden rounded-lg border-2 border-slate-700 bg-slate-700 hover:border-[#fdf100]">
                  <img src={p.url} alt="" className="h-full w-full object-contain" />
                </button>
                {!post.images.some((m) => m.pic === p.id) && (
                  <button type="button" aria-label={`Delete saved picture ${i + 1}`} onClick={() => tools.current.pictures.remove(p.id)} className="min-h-[32px] w-full text-xs text-slate-400 hover:text-white">
                    Delete
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">Your last {KEEP} are kept on this device only.</p>
        </div>
      )}
    </section>
  );
  const zoomButtons = (
    <>
      <button type="button" className={`${plainBtn} !min-h-[44px] !w-11 !px-0 !text-lg`} onClick={() => zoomBy(1.35)} aria-label="Zoom in">
        +
      </button>
      <button type="button" className={`${plainBtn} !min-h-[44px] !w-11 !px-0 !text-lg`} onClick={() => zoomBy(1 / 1.35)} aria-label="Zoom out">
        −
      </button>
      {post.view && (
        <button type="button" className={`${plainBtn} !min-h-[44px] !w-11 !px-0 !text-xs`} onClick={() => change((p) => ({ ...p, view: null }))} aria-label="Frame the weather for me">
          Fit
        </button>
      )}
    </>
  );
  const mapTab = (
    <section className="space-y-6" aria-label="Map" data-onion-panel="map">
      <div className="space-y-2">
        <div className="mb-5 lg:hidden">
          <Head>Zoom</Head>
          <div className="flex gap-2">{zoomButtons}</div>
        </div>
        <Head>Shape</Head>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Shape">
          {Object.entries(SHAPES).map(([id, s]) => (
            <button key={id} type="button" aria-pressed={post.shape === id} className={pick(post.shape === id)} onClick={() => change((p) => ({ ...p, shape: id }))}>
              {s.use}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <Head>Storm Prediction Center</Head>
        <div className="flex flex-wrap gap-2" role="group" aria-label="SPC outlook">
          {SPC.map(([id, label]) => (
            <button key={label} type="button" aria-pressed={post.map.spc === id} className={pick(post.map.spc === id)} onClick={() => setMap({ spc: id, day: !id || daysFor(id).includes(post.map.day) ? post.map.day : daysFor(id)[0] })}>
              {label}
            </button>
          ))}
        </div>
        {post.map.spc && (
          <div className="flex gap-2" role="group" aria-label="Day">
            {daysFor(post.map.spc).map((d) => (
              <button key={d} type="button" aria-pressed={post.map.day === d} className={pick(post.map.day === d)} onClick={() => setMap({ day: d })}>
                {d === 1 ? 'Today' : d === 2 ? 'Tomorrow' : 'Day 3'}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="space-y-2">
        <Head>NWS alerts in effect now</Head>
        {!scene?.alertEvents && <p className="text-sm text-slate-400">{scene?.failed.some((f) => f.what === 'NWS alerts') ? "The list couldn't be loaded." : 'Loading the list'}</p>}
        <div className="flex max-h-64 flex-wrap gap-2 overflow-y-auto" role="group" aria-label="NWS alerts">
          {[...chosenOff.map((event) => ({ event, n: 0 })), ...alertList].map(({ event, n, color }) => {
            const on = post.map.alerts.includes(event);
            return (
              <button key={event} type="button" aria-pressed={on} className={`${pick(on)} !px-2.5 !text-xs`} onClick={() => setMap({ alerts: on ? post.map.alerts.filter((x) => x !== event) : [...post.map.alerts, event] })}>
                <span className="mr-1.5 h-3 w-3 rounded-sm" style={{ background: color || '#475569' }} aria-hidden="true" />
                {event} {scene?.alertEvents ? `(${n})` : ''}
              </button>
            );
          })}
        </div>
      </div>
      <div className="space-y-2">
        <Head>Hurricane Center</Head>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={post.map.nhc} className={pick(post.map.nhc)} onClick={() => setMap({ nhc: !post.map.nhc })}>
            7-day areas
          </button>
          {post.map.nhc && scene?.nhc && !scene.nhc.current && scene.nhc.areas.length > 0 && (
            <button type="button" aria-pressed={!!post.map.nhcOld} className={pick(!!post.map.nhcOld)} onClick={() => setMap({ nhcOld: !post.map.nhcOld })}>
              Show the old outlook ({scene.nhc.issuedText})
            </button>
          )}
        </div>
      </div>
      <div className="space-y-2">
        <Head>Background</Head>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Background">
          {[['terrain', 'Land'], ['infrared', 'Color satellite']].map(([id, label]) => (
            <button key={id} type="button" aria-pressed={post.map.base === id} className={pick(post.map.base === id)} onClick={() => setMap({ base: id })}>
              {label}
            </button>
          ))}
          <button type="button" aria-pressed={post.map.labels} className={pick(post.map.labels)} onClick={() => setMap({ labels: !post.map.labels })}>
            City and state names
          </button>
          <button type="button" aria-pressed={post.source} className={pick(post.source)} onClick={() => change((p) => ({ ...p, source: !p.source }))} data-onion-source>
            Small source line
          </button>
        </div>
      </div>
    </section>
  );

  const selText = sel && layout?.texts.find((t) => t.id === sel.id);
  const selArrow = sel && layout?.arrows.find((a) => a.id === sel.id);
  const selCircle = sel && layout?.circles.find((c) => c.id === sel.id);
  const selImage = sel && layout?.images.find((m) => m.id === sel.id);
  const trouble = [...(pics.includes('missing') ? ["One of your pictures isn't on this device any more. Add it again, or remove it under Photos."] : []), ...(scene?.failed || []).map((f) => `${f.what}: ${f.why}`), ...(mapState?.outlines ? ["The map's borders couldn't be loaded."] : []), ...(mapState?.missing && !mapState.loading ? ['Part of the map picture didn’t load.'] : []), ...(letters === false ? ["The lettering couldn't be loaded, so a plainer one is used."] : [])];
  const again = () => {
    tools.current.map.retry();
    tools.current.data.refresh();
    if (!letters) loadLetters().then(setLetters);
  };

  return (
    <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Make a post" className="fixed inset-0 z-[60] flex flex-col bg-[#050a16] text-slate-200 outline-none" data-onion-maker data-ready={waiting ? undefined : ''}>
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2 sm:px-5">
        <button type="button" className={plainBtn} onClick={close} data-onion-close>
          Done
        </button>
        <h2 className="hidden truncate text-base font-bold text-white sm:block">{KINDS.find((k) => k.id === post.kind).title}</h2>
        <div className="flex gap-2">
          <button type="button" className={plainBtn} onClick={H.undo} disabled={!H.canUndo}>
            Undo
          </button>
          <button type="button" className={plainBtn} onClick={again}>
            Refresh
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative flex shrink-0 flex-col items-center justify-center px-3 pb-2 lg:min-w-0 lg:flex-1 lg:px-6">
          <div className="relative" style={{ width: `min(100%, calc(var(--room) * ${size.w / size.h}))` }} data-onion-picture>
            <canvas
              ref={canvas}
              className="block h-auto w-full cursor-grab touch-none select-none rounded active:cursor-grabbing"
              style={{ aspectRatio: `${size.w} / ${size.h}` }}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              role="img"
              aria-label={`Your post: ${captionOf(post)}`}
            />
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden="true">
              {selText && <rect x={selText.rect.x - 6} y={selText.rect.y - 6} width={selText.rect.w + 12} height={selText.rect.h + 12} fill="none" stroke="#38bdf8" strokeWidth={5 * u} strokeDasharray={`${16 * u} ${10 * u}`} />}
              {selImage && <rect x={selImage.rect.x} y={selImage.rect.y} width={selImage.rect.w} height={selImage.rect.h} fill="none" stroke="#38bdf8" strokeWidth={5 * u} strokeDasharray={`${16 * u} ${10 * u}`} />}
              {selArrow && [selArrow.from, selArrow.to].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={18 * u} fill="rgba(56,189,248,.35)" stroke="#fff" strokeWidth={5 * u} />)}
              {selCircle && <circle cx={selCircle.x} cy={selCircle.y} r={16 * u} fill="rgba(56,189,248,.5)" stroke="#fff" strokeWidth={5 * u} />}
            </svg>
            {waiting && (
              <p className="absolute bottom-2 left-2 rounded bg-black/80 px-3 py-1.5 text-sm font-semibold text-white" role="status">
                {scene?.loading.length ? `Loading ${scene.loading[0]}` : 'Loading the map'}
              </p>
            )}
          </div>
          {/* (Beside the picture, never on it; on a phone they're under Map, and two fingers work.) */}
          <div className="absolute bottom-2 right-2 hidden flex-col gap-1.5 lg:flex">{zoomButtons}</div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col border-t border-slate-800 lg:w-[26rem] lg:flex-none lg:border-l lg:border-t-0">
          <div className="grid shrink-0 grid-cols-4 border-b border-slate-800" role="tablist" aria-label="Edit">
            {[['words', 'Words'], ['map', 'Map'], ['arrows', 'Arrows'], ['photos', 'Photos']].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`min-h-[48px] border-b-4 text-base font-bold ${tab === id ? 'border-[#fdf100] text-white' : 'border-transparent text-slate-400 hover:text-white'}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {stale && (
              <div className="rounded-lg bg-slate-800 p-3 text-sm text-white" role="status">
                These words are from {new Date(opened.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. The map shows the weather now.
                <button type="button" onClick={rewrite} disabled={!settled} className="mt-1 block font-bold text-[#fdf100] underline underline-offset-4">
                  Write them again for today
                </button>
              </div>
            )}
            {trouble.length > 0 && (
              <div className="rounded-lg border-2 border-red-400/60 p-3 text-sm text-red-100" role="alert" data-onion-trouble>
                {trouble.map((t) => (
                  <p key={t}>{t}</p>
                ))}
                <button type="button" onClick={again} className="mt-1 font-bold underline underline-offset-4">
                  Try again
                </button>
              </div>
            )}
            {(scene?.notes || []).map((n) => (
              <p key={n} className="rounded-lg bg-slate-800 p-3 text-sm text-white" role="status" data-onion-note>
                {n}
              </p>
            ))}
            {tab === 'words' ? wordsTab : tab === 'map' ? mapTab : tab === 'arrows' ? arrowsTab : photosTab}
          </div>
          <div className="shrink-0 border-t border-slate-800 p-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
            {message && (
              <p className="mb-2 text-sm text-white" role="status" data-onion-message>
                {message}
              </p>
            )}
            <div className="flex gap-2">
              <button type="button" className={`${mainBtn} min-h-[48px] flex-1 !text-base`} onClick={save} disabled={waiting || saving} data-onion-save>
                {waiting ? 'Loading' : saving ? 'Saving' : isPhone() ? 'Save to phone' : 'Save picture'}
              </button>
              <button type="button" className={plainBtn} onClick={copyWords} disabled={!post.written}>
                Copy words
              </button>
            </div>
          </div>
        </div>
      </div>
      {/* How tall the picture may be: half the screen on a phone, nearly all of it on a computer. */}
      <style>{'[data-onion-maker]{--room:46dvh}@media(min-width:1024px){[data-onion-maker]{--room:calc(100dvh - 6rem)}}'}</style>
    </div>
  );
}
