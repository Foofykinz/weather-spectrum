// Which of your stored files (the media store: pictures, clips, sound) a
// piece of work refers to. One list for every place that asks: Delete in the
// media library, the hourly cleanup of files never saved, and what an open tab
// tells the other tabs it uses. Add a new kind of reference here and all of
// them follow.
//
// state: a project's saved state (Studio's snapshot), or the same shape built
// from the open piece. -> Set of media ids
export function mediaRefsOf(st) {
  const ids = new Set();
  const add = (id) => {
    if (id && typeof id === 'string' && !id.startsWith('brand:')) ids.add(id); // brand: a brand kit's own picture, not a stored file
  };
  if (!st || typeof st !== 'object') return ids;
  for (const t of Object.values(st.media || {})) add(t?.mediaId); // music and voiceover
  for (const l of st.layers || []) add(l?.mediaId); // layer images (saved before compositions)
  for (const e of st.composition?.elements || []) add(e?.asset); // elements' pictures and clips
  for (const a of st.composition?.assets || []) add(a?.id); // the composition's asset list
  add(st.words?.thumb?.photoId); // thumbnail photo
  add(st.composition?.replay?.kept); // an Outbreak Replay's event, as loaded (kept so it reopens the same)
  for (const it of st.words?.edits?.scenes || []) add(it?.mediaId); // clip scenes
  return ids;
}

// A saved design's pictures.
export const designMediaRefs = (d) => new Set((d?.assets || []).filter((a) => typeof a === 'string'));
