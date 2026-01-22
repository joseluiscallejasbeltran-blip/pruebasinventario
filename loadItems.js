const loadItems = async () => {
  // new behavior: look for a small index of chunk files (data/items/index.json),
  // fetch all chunks listed there and concatenate them for a single items array.
  // If the index isn't present or fails, fall back to the legacy all.json for compatibility.
  const indexPath = 'data/items/index.json';
  try {
    const idxRes = await fetch(indexPath);
    if(!idxRes.ok) throw new Error('index not found');
    const chunks = await idxRes.json();
    if(!Array.isArray(chunks) || chunks.length === 0) throw new Error('no chunks listed');
    const promises = chunks.map(async (rel) => {
      const p = `data/items/${rel}`;
      const r = await fetch(p);
      if(!r.ok) throw new Error(`Failed to fetch chunk ${p}`);
      return r.json();
    });
    const arrays = await Promise.all(promises);
    // flatten arrays into one items array
    return arrays.flat();
  } catch (err) {
    // fallback to legacy single-file source
    const legacy = 'data/items/all.json';
    const res = await fetch(legacy);
    if(!res.ok) throw new Error(`Could not fetch ${legacy}`);
    const data = await res.json();
    return data;
  }
};

export default loadItems;