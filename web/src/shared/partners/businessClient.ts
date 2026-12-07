import { createResource } from '../data/resource';
import type { PartnerResult } from './partnersClient';

/**
 * Business partners client (migration 0014): pandits, shop owners, small business owners and others
 * register places and dates. Fixed choices only; the server takes name and email from the person's
 * own Google token. The public list carries the display name and fixed choices, no contact detail.
 */
export type BusinessCategory = 'pandit' | 'shop' | 'small_business' | 'misc';

/** Must match BUSINESS_SERVICES in the Worker (src/routes/partners.ts). */
export const BUSINESS_SERVICES: Readonly<Record<BusinessCategory, readonly string[]>> = {
  pandit: ['pinda_pradanam', 'snanam_puja', 'homam', 'other_rituals'],
  shop: ['puja_items', 'food_snacks', 'clothes', 'souvenirs'],
  small_business: ['tea_food_stall', 'local_transport', 'photography', 'lodging_help'],
  misc: ['other'],
};
export const BUSINESS_CATEGORIES: readonly BusinessCategory[] = [
  'pandit',
  'shop',
  'small_business',
  'misc',
];
export const MAX_BUSINESS_LISTINGS = 10;

export interface BusinessListing {
  readonly id: string;
  readonly category: BusinessCategory;
  readonly service: string;
  readonly ghatId: string;
  readonly fromDate: string;
  readonly toDate: string;
}

export interface PublicBusinessListing extends BusinessListing {
  readonly name: string;
}

export type BusinessMe =
  | { readonly status: 'unavailable' | 'signin' | 'none' }
  | {
      readonly status: 'pending' | 'approved' | 'rejected' | 'suspended';
      readonly listings: readonly BusinessListing[];
    };

export interface ListingInput {
  readonly category: BusinessCategory;
  readonly service: string;
  readonly ghatId: string;
  readonly fromDate: string;
  readonly toDate: string;
}

const BASE = '/api/v1/partners/business';
const TIMEOUT_MS = 10_000;
const GHAT_ID = /^[a-z0-9][a-z0-9/-]{0,63}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Fetch = typeof fetch;
const defaultFetch: Fetch = (input, init) => fetch(input, init);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseListing(row: unknown): BusinessListing {
  if (!isRecord(row)) throw new Error('Business listing does not match its contract');
  const { id, category, service, ghatId, fromDate, toDate } = row;
  if (
    typeof id !== 'string' ||
    typeof category !== 'string' ||
    !(category in BUSINESS_SERVICES) ||
    typeof service !== 'string' ||
    !BUSINESS_SERVICES[category as BusinessCategory].includes(service) ||
    typeof ghatId !== 'string' ||
    !GHAT_ID.test(ghatId) ||
    typeof fromDate !== 'string' ||
    !DATE.test(fromDate) ||
    typeof toDate !== 'string' ||
    !DATE.test(toDate)
  ) {
    throw new Error('Business listing does not match its contract');
  }
  return { id, category: category as BusinessCategory, service, ghatId, fromDate, toDate };
}

function send(request: Fetch, path: string, method: 'GET' | 'POST', body?: unknown) {
  return request(`${BASE}${path}`, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

function resultFor(status: number): PartnerResult {
  if (status === 404 || status === 503) return 'unavailable';
  if (status === 401) return 'signin';
  if (status === 429) return 'limited';
  if (status === 403 || status === 409 || status === 400) return 'refused';
  return 'failed';
}

/** The signed-in person's own registration. Never contains their name or email. */
export async function loadBusiness(request: Fetch = defaultFetch): Promise<BusinessMe> {
  const response = await send(request, '', 'GET');
  if (response.status === 404 || response.status === 503) return { status: 'unavailable' };
  if (response.status === 401) return { status: 'signin' };
  if (response.status !== 200)
    throw new Error(`Business status failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  if (!isRecord(body)) throw new Error('Business status does not match its contract');
  const { status, listings } = body;
  if (status === 'none') return { status: 'none' };
  if (
    (status === 'pending' ||
      status === 'approved' ||
      status === 'rejected' ||
      status === 'suspended') &&
    Array.isArray(listings)
  ) {
    return { status, listings: listings.map(parseListing) };
  }
  throw new Error('Business status does not match its contract');
}

export async function applyAsBusiness(
  input: ListingInput & { readonly credential: string; readonly locale: 'te' | 'en' | 'hi' },
  request: Fetch = defaultFetch,
): Promise<PartnerResult> {
  const response = await send(request, '/apply', 'POST', { ...input, consent: true, adult: true });
  return response.status === 201 ? 'ok' : resultFor(response.status);
}

export async function addListing(
  input: ListingInput,
  request: Fetch = defaultFetch,
): Promise<PartnerResult> {
  const response = await send(request, '/listings', 'POST', input);
  return response.status === 201 ? 'ok' : resultFor(response.status);
}

export async function removeListing(
  id: string,
  request: Fetch = defaultFetch,
): Promise<PartnerResult> {
  const response = await send(request, '/listings/remove', 'POST', { id });
  return response.status === 204 ? 'ok' : resultFor(response.status);
}

/** Pilgrim read: approved partners whose dates have not ended. Null when partners are off. */
export async function fetchPublicBusiness(
  request: Fetch = defaultFetch,
): Promise<readonly PublicBusinessListing[] | null> {
  const response = await request(`${BASE}/list`, {
    method: 'GET',
    credentials: 'omit',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 404 || response.status === 503) return null;
  if (response.status !== 200) throw new Error(`Business list failed: ${String(response.status)}`);
  const body: unknown = await response.json();
  const list = isRecord(body) ? body['listings'] : undefined;
  if (!Array.isArray(list)) throw new Error('Business list does not match its contract');
  return list.map((row) => {
    const listing = parseListing(row);
    const name = isRecord(row) && typeof row['name'] === 'string' ? row['name'] : '';
    return { ...listing, name };
  });
}

export const publicBusinessResource = createResource(fetchPublicBusiness, 10 * 60_000);
