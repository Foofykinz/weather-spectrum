// The post being worked on, kept in this browser (one: the last), and the choices that carry over
// to the next post (shape, source line). Words and places only: the weather is always loaded new.
import { remembered, remember } from '../remember';
import { readPost, SHAPES } from './model.js';

const KEY = 'ws.onion.draft';
const PREFS = 'ws.onion.prefs';
export function readDraft() {
  const d = remembered(KEY, null);
  const post = readPost(d?.post);
  return post ? { post, at: Number(d.at) || 0 } : null;
}
export const keepDraft = (post) => {
  remember(KEY, { post, at: Date.now() });
  remember(PREFS, { shape: post.shape, source: post.source });
};
export function prefs() {
  const p = remembered(PREFS, {});
  return { shape: SHAPES[p.shape] ? p.shape : 'alex', source: p.source !== false };
}
