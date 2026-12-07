// GET /api/reviews
// Serves the reviews list for the shine-reviews carousel, in the exact JSON
// shape the old Wix Velo /_functions/reviews returned.
//
// DECISION (Shine): the review TEXT stays MANUAL/curated (data/reviews.js) --
// the Google Business Profile is a service-area business, so the public Places
// API won't reliably hand over review snippets. But the COUNT is pulled LIVE
// from Google (userRatingCount, the cheap "Essentials" field) so it self-updates
// instead of being hand-maintained. Falls back to the curated count when the
// key is missing or Google errors. Heavily cached; CORS open (press fetches it).

import { reviewsData } from '../data/reviews.js';

const API_KEY = process.env.GOOGLE_PLACES_API_KEY || '';
const PLACE_ID = process.env.GOOGLE_PLACE_ID || 'ChIJVcsOoDYD5kAR8S8GlpH3jnk';

// Live rating + count only (no reviews field -> stays on the cheap SKU).
async function fetchStats() {
  if (!API_KEY || !PLACE_ID) return null;
  const resp = await fetch(`https://places.googleapis.com/v1/places/${PLACE_ID}`, {
    headers: {
      'X-Goog-Api-Key': API_KEY,
      'X-Goog-FieldMask': 'rating,userRatingCount'
    }
  });
  if (!resp.ok) { console.error('places', resp.status, (await resp.text()).slice(0, 300)); return null; }
  const p = await resp.json();
  console.log('places count', p.userRatingCount);
  return {
    count: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
    rating: typeof p.rating === 'number' ? p.rating : null
  };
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

  let stats = null;
  try { stats = await fetchStats(); } catch { stats = null; }
  if (!stats || stats.count == null) { const n = await fetchAuraCount(); if (n) stats = { ...(stats || {}), count: n }; }

  res.status(200).json({
    configured: true,
    reviews: reviewsData.reviews,                         // manual / curated text
    summary: {
      totalReviewCount: (stats && stats.count != null) ? stats.count : reviewsData.reviewCount,
      averageRating: (stats && stats.rating != null) ? stats.rating : reviewsData.averageRating,
      reviewsUrl: reviewsData.reviewsUrl
    }
  });
}
