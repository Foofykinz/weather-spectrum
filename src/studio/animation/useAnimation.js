// Studio's hook for Animation Corner templates (uses: 'anim').
//
// The spec lives in the composition (doc.anim), so saving, undo/redo, backups
// and Remix carry it like any other composition field. This hook:
//   - loads the spec's data (cancelled when superseded or on leaving),
//   - builds the controller (src/studio/animation/controller.js),
//   - lays the composition out when a template is picked or the area changes,
//   - applies setting changes to the controller (redraw only),
//   - gives Studio the "piece" (duration, parts.replay = the controller).
//
// No JSX here; the controls live in src/components/studio/AnimationPanel.jsx.

import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultSpec, dataKey, animTemplate } from './templates.js';
import { createAnimation } from './controller.js';
import { animDocument, retimeAnim } from './document.js';
import { loadAnimation } from './load.js';
import { presetStyle } from './presets.js';

const sameRegion = (a, b) => JSON.stringify(a?.data?.region || null) === JSON.stringify(b?.data?.region || null);

export function useAnimation({ active, template, cdoc, setComp, format }) {
  const own = active && cdoc?.anim?.template === template ? cdoc.anim : null;
  const want = useMemo(() => (active ? own || defaultSpec(template) : null), [active, template, own]);
  const key = active && want ? `${template}|${dataKey(want)}` : '';
  const [state, setState] = useState({ status: 'idle', key: '' });
  const [progress, setProgress] = useState(null);
  const [tick, setTick] = useState(0);
  const cdocRef = useRef(cdoc);
  cdocRef.current = cdoc;
  const wantRef = useRef(want);
  wantRef.current = want;

  // Load (and cancel) by data key.
  useEffect(() => {
    if (!key) return undefined;
    const ac = new AbortController();
    let alive = true;
    let made = null;
    setState({ status: 'loading', key });
    setProgress(null);
    const spec = wantRef.current;
    loadAnimation(spec, { signal: ac.signal, onProgress: (done, total, what) => alive && setProgress({ done, total, what }) })
      .then(({ view, region }) => {
        if (!alive) return view.dispose?.();
        made = createAnimation(view, spec);
        setState({ status: 'ok', key, anim: made, region, spec });
      })
      .catch((err) => alive && setState({ status: 'error', key, error: err.message || String(err), code: err.code || null }));
    return () => {
      alive = false;
      ac.abort();
      // (the controller made for this key is disposed with it)
      if (made) setTimeout(() => made.dispose(), 0);
    };
  }, [key]);

  const anim = state.status === 'ok' && state.key === key ? state.anim : null;

  // Lay out the composition: a template picked fresh, or a new area to frame.
  useEffect(() => {
    if (!anim || !active) return;
    const doc = cdocRef.current;
    const mine = doc?.anim?.template === template;
    if (mine && doc.animTemplate && sameRegion(doc.anim, state.spec)) return;
    const t = animTemplate(template);
    const spec = mine ? { ...state.spec, ...doc.anim } : state.spec;
    const info = { box: state.region.box, title: anim.words('title', 0) || t.label, kind: t.kind, playback: anim.spec.playback, closeAt: anim.phases(spec).closeAt };
    setComp(animDocument(template, format, info, spec));
  }, [anim]); // eslint-disable-line react-hooks/exhaustive-deps

  // Settings changed in the composition: the controller follows (redraw only).
  const cfg = JSON.stringify(own || null);
  useEffect(() => {
    if (!anim || !own) return;
    anim.set(own);
    setTick((n) => n + 1);
  }, [anim, cfg]); // eslint-disable-line react-hooks/exhaustive-deps

  // Change settings: playback changes retime the opening/closing elements.
  const update = (patch) => {
    const doc = cdocRef.current;
    const cur = doc.anim?.template === template ? doc.anim : wantRef.current;
    const next = {
      ...cur,
      ...patch,
      data: patch.data ? { ...cur.data, ...patch.data } : cur.data,
      playback: patch.playback ? { ...cur.playback, ...patch.playback } : cur.playback,
      look: patch.look ? { ...cur.look, ...patch.look } : cur.look,
      template,
    };
    let elements = doc.elements;
    if (patch.playback && anim) {
      const pb = { ...anim.spec.playback, ...next.playback };
      const fix = retimeAnim(elements, pb, anim.phases({ ...next, playback: pb }));
      elements = elements.map((e) => (fix[e.id] ? { ...e, ...fix[e.id] } : e));
    }
    setComp({ ...doc, anim: next, elements });
  };

  // Lay the composition out again (another look): the settings stay, element edits are replaced.
  const relayout = (patch = {}) => {
    if (!anim) return update(patch);
    const doc = cdocRef.current;
    const cur = doc.anim?.template === template ? doc.anim : wantRef.current;
    const spec = { ...cur, ...patch, template };
    // A new look starts from its own ramp and glow (the data's values are unchanged).
    if (patch.preset) spec.look = { ...cur.look, ramp: presetStyle(patch.preset).ramp, glow: presetStyle(patch.preset).glow };
    const t = animTemplate(template);
    const info = { box: state.region.box, title: anim.words('title', 0) || t.label, kind: t.kind, playback: anim.spec.playback, closeAt: anim.phases(spec).closeAt };
    setComp(animDocument(template, format, info, spec));
  };

  const piece = () => {
    if (!anim) return null;
    const label = animTemplate(template)?.label || 'Animation';
    const d = anim.spec.data || {};
    return {
      duration: anim.length(),
      fileBase: `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${(state.region?.label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${d.from || ''}`.replace(/-+$/, ''),
      title: label,
      parts: { kind: 'replay', replay: anim },
      draw: (ctx) => {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = cdocRef.current?.canvas?.background?.color || '#060912';
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.restore();
      },
    };
  };

  return {
    active,
    status: !active ? 'idle' : state.key === key ? state.status : 'loading',
    error: state.key === key ? state.error : null,
    code: state.key === key ? state.code : null,
    progress,
    anim,
    spec: own || want,
    region: state.region || null,
    tick,
    loadKey: key,
    update,
    relayout,
    piece,
  };
}
