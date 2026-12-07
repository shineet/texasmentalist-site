// GET /api/reviewCount
// Serves the site-wide review count ({"reviewCount":N}). Pulls LIVE from the
// Google Places API (userRatingCount, the cheap "Essentials" field) when
// GOOGLE_PLACES_API_KEY + GOOGLE_PLACE_ID are set; falls back to the curated
// count in data/reviews.js otherwise. Consumed by the carousel AND the
// my-repertoire landing pages, so the Worker keeps the old /_functions/reviewCount
// URL pointing here. Heavily cached. CORS open for cross-origin fetches.

import { reviewsData } from '../data/reviews.js';

const API_KEY = process.env.GOOGLE_PLACES_API_KEY || '';
const PLACE_ID = process.env.GOOGLE_PLACE_ID || 'ChIJVcsOoDYD5kAR8S8GlpH3jnk';

async function fetchCount() {
  if (!API_KEY || !PLACE_ID) return null;
  const resp = await fetch(`https://places.googleapis.com/v1/places/${PLACE_ID}`, {
    headers: {
      'X-Goog-Api-Key': API_KEY,
      'X-Goog-FieldMask': 'userRatingCount'
    }
  });
  if (!resp.ok) { console.error('places', resp.status, (await resp.text()).slice(0, 300)); return null; }
  const p = await resp.json();
  console.log('places count', p.userRatingCount);
  return typeof p.userRatingCount === 'number' ? p.userRatingCount : null;
}

// Fallback when Google refuses the key (403 since late 2026): the count Aura reads on the
// Google listing every 2 hours and keeps on its cloud copy (2026-12-07).
async function fetchAuraCount() {
  try {
    const r = await fetch('https://aura-shine.fly.dev/review_count', { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return null;
    const j = await r.json();
    return Number.isInteger(j.reviewCount) && j.reviewCount > 0 ? j.reviewCount : null;
  } catch { return null; }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');

  let count = null;
  try { count = await fetchCount(); } catch { count = null; }
  if (count == null) count = await fetchAuraCount();

  res.status(200).json({ reviewCount: count == null ? reviewsData.reviewCount : count });
}
