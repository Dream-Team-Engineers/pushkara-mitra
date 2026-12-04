import { describe, expect, it } from 'vitest';
import {
  handlePublicAmenities,
  parseOverpassAmenities,
  type AmenitiesFetcher,
} from '../../src/routes/amenities';

const SAMPLE = {
  elements: [
    {
      type: 'node',
      id: 1,
      lat: 17.0085,
      lon: 81.7671,
      tags: { amenity: 'toilets', name: 'Pushkar Ghat Toilets' },
    },
    {
      type: 'way',
      id: 2,
      center: { lat: 17.009, lon: 81.768 },
      tags: { amenity: 'drinking_water' },
    },
    {
      type: 'node',
      id: 3,
      lat: 17.01,
      lon: 81.77,
      tags: { amenity: 'pharmacy', name: 'River Medical' },
    },
    {
      type: 'node',
      id: 4,
      lat: 25.0,
      lon: 81.77,
      tags: { amenity: 'parking', name: 'Outside bbox' },
    },
  ],
};

describe('parseOverpassAmenities', () => {
  it('parses toilets, water, firstAid and parking inside the Rajahmundry bbox', () => {
    const items = parseOverpassAmenities(SAMPLE);
    expect(items).toHaveLength(3);
    expect(items.map((i) => i.kind)).toEqual(['toilets', 'water', 'firstAid']);
    expect(items[1]?.name).toBeNull();
  });
});

describe('GET /api/public/amenities', () => {
  it('returns parsed amenities and rejects unexpected query params', async () => {
    const fetcher: AmenitiesFetcher = () => Promise.resolve(Response.json(SAMPLE));
    const ok = await handlePublicAmenities(
      new URL('https://pushkaramitra.app/api/public/amenities'),
      fetcher,
    );
    expect(ok.status).toBe(200);
    const bad = await handlePublicAmenities(
      new URL('https://pushkaramitra.app/api/public/amenities?lat=17'),
      fetcher,
    );
    expect(bad.status).toBe(400);
  });
});
