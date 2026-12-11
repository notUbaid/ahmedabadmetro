import type { VercelRequest, VercelResponse } from '@vercel/node';
import { AHMEDABAD_BOUNDS, applyCorsHeaders, firstQueryValue } from './_lib/cors';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { originAllowed } = applyCorsHeaders(req, res, 'GET, OPTIONS');

  if (!originAllowed) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  // Handle OPTIONS requests
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Only allow GET requests
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Validate strict scalar string parameters so array HTTP parameter pollution returns 400 cleanly
  const rawQueryParams = [req.query.startLng, req.query.startLat, req.query.endLng, req.query.endLat];
  if (rawQueryParams.some((c) => typeof c !== 'string' || !/^-?\d+(\.\d+)?$/.test(c.trim()))) {
    return res.status(400).json({ error: 'Missing or invalid parameters: startLng, startLat, endLng, endLat' });
  }
  const rawCoords = (rawQueryParams as string[]).map((c) => c.trim());

  const sLng = parseFloat(rawCoords[0]);
  const sLat = parseFloat(rawCoords[1]);
  const eLng = parseFloat(rawCoords[2]);
  const eLat = parseFloat(rawCoords[3]);

  // Restrict to Ahmedabad–Gandhinagar transit operational bounding box
  const inBounds = (lng: number, lat: number) =>
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= AHMEDABAD_BOUNDS.minLng &&
    lng <= AHMEDABAD_BOUNDS.maxLng &&
    lat >= AHMEDABAD_BOUNDS.minLat &&
    lat <= AHMEDABAD_BOUNDS.maxLat;
  if (!inBounds(sLng, sLat) || !inBounds(eLng, eLat)) {
    return res.status(400).json({
      error: 'Coordinates outside Ahmedabad–Gandhinagar transit bounding box (72.40–72.78 E, 22.90–23.30 N)',
    });
  }

  const apiKey = process.env.ORS_API_KEY;

  if (!apiKey) {
    console.error('No ORS_API_KEY configured in server environment');
    return res.status(500).json({
      error: 'ORS API key not configured'
    });
  }

  try {
    const url = `https://api.openrouteservice.org/v2/directions/foot-walking?api_key=${encodeURIComponent(apiKey)}&start=${rawCoords[0]},${rawCoords[1]}&end=${rawCoords[2]},${rawCoords[3]}`;

    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });

    if (!response.ok) {
      const errorData = await response.text();
      console.error('ORS API error response:', response.status, errorData);
      return res.status(response.status).json({
        error: 'ORS API error',
        status: response.status
      });
    }

    const data = await response.json();
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).json(data);
  } catch (error) {
    console.error('Walking route API error:', error);
    return res.status(500).json({
      error: 'Failed to fetch walking route'
    });
  }
}
