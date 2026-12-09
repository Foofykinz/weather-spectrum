// A finished gallery design (gallery.js kind 'piece', plan L6): a whole Studio piece, saved as a
// file in the site (public/studio/gallery/<id>.json) by scripts/e2e/make-gallery-pieces.mjs, that
// opens as a new, untitled piece. Its data is real and archived: fixed past dates (and kept
// values where the source changes), so the example shows the same weather every time it opens.
//
// File: { format: 'ws-gallery-piece', v: 1, id, made: ISO, data: 'what the data is and when', state }
// state: a project snapshot (Studio's own, SNAPSHOT_VERSION or older: migrated like a project).
//
// What's checked and taken out on reading (the file is ours, but never trusted blindly):
//   - the format, version and snapshot shape;
//   - at most MAX_BYTES of text;
//   - anything that belongs to the person who made it: sound (media), a brand kit (kitId);
//   - a piece that needs a file of its own (a picture or clip in the maker's browser) is refused.

export const GALLERY_PIECE_FORMAT = 'ws-gallery-piece';
export const MAX_BYTES = 3 * 1024 * 1024;

// -> { state, data } or { error }
export function readGalleryPiece(text, maxVersion) {
  if (typeof text !== 'string' || text.length > MAX_BYTES) return { error: 'This example is too large to open.' };
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    return { error: "This example couldn't be read." };
  }
  if (j?.format !== GALLERY_PIECE_FORMAT || j.v !== 1) return { error: "This example isn't a Studio design." };
  const st = j.state;
  if (!st || typeof st !== 'object' || typeof st.template !== 'string' || !Number.isFinite(st.v)) return { error: "This example's design couldn't be read." };
  if (st.v > maxVersion) return { error: 'This example was made by a newer Studio. Reload the page.' };
  const els = st.composition?.elements;
  if (st.composition && !Array.isArray(els)) return { error: "This example's design couldn't be read." };
  if ((els || []).some((e) => e?.asset)) return { error: 'This example uses a file that is not part of it.' };
  return {
    state: { ...st, media: null, design: { ...(st.design || {}), kitId: null } },
    data: typeof j.data === 'string' ? j.data : '',
  };
}

// The file for a piece (the gallery script).
export const galleryPieceFile = (id, state, data, made = new Date().toISOString()) => ({ format: GALLERY_PIECE_FORMAT, v: 1, id, made, data, state: { ...state, media: null, design: { ...(state.design || {}), kitId: null } } });
