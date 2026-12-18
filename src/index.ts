import { d1Repository, type Repository } from './db/repository';
import { GroupLocation } from './durable-objects/GroupLocation';
import { memoryStore } from './http/edgeCache';
import { envFlags } from './flags';
import { publicError } from './http/errors';
import {
  handlePublicAmenities,
  PUBLIC_AMENITIES_PATH,
  type PublicAmenity,
} from './routes/amenities';
import { handlePublicAlerts, PUBLIC_ALERTS_PATH, type Alert } from './routes/alerts';
import {
  handlePublicCulture,
  PUBLIC_CULTURE_PATH,
  type CultureArticle,
  type CultureLocale,
} from './routes/culture';
import { AUTH_PREFIX, handleAuth } from './routes/googleAuth';
import {
  handlePublicHelpPoints,
  PUBLIC_HELP_POINTS_PATH,
  type LiveHelpPoint,
} from './routes/helpPoints';
import {
  handlePublicLandmarks,
  PUBLIC_LANDMARKS_PATH,
  type LandmarkCard,
} from './routes/landmarks';
import { handleMapArchive, MAP_ARCHIVE_PATH } from './routes/mapArchive';
import { handlePublicMedia, PUBLIC_MEDIA_PATH } from './routes/media';
import { handlePublicCms } from './routes/cms';
import {
  syncNoticesFromSheets,
  syncRiverFromSheets,
  syncTimetablesFromSheets,
} from './google/sheets';
import { syncYouTubePlaylist } from './google/youtube';
import { handlePublicNews, PUBLIC_NEWS_PATH, type NewsItem } from './routes/news';
import {
  handlePublicRiver,
  PUBLIC_RIVER_PATH,
  validFeedUrl,
  type RiverReading,
} from './routes/river';
import { handlePublicStays, PUBLIC_STAYS_PATH, type LiveStay } from './routes/stays';
import { handlePublicTravel, PUBLIC_TRAVEL_PATH, type TransitHub } from './routes/travel';
import { handlePublicWeather, PUBLIC_WEATHER_PATH, type Weather } from './routes/weather';
import { handlePublicContent, PUBLIC_CONTENT_PREFIX } from './routes/publicContent';
import { handlePublicInformation, PUBLIC_INFORMATION_PATH } from './routes/publicInformation';
import { handleV1, V1_PREFIX } from './routes/v1';
import { withSecurityHeaders } from './security/headers';
import { PARTNER_RETENTION_ENDS_AT } from './retention';
import { bindingRateLimiter, type RateLimitBinding } from './security/rateLimit';
import { remindUnacknowledgedSos } from './sos/escalation';
import { sosResponder, sosResponderConfig, type SosResponder } from './sos/responder';

export { GroupLocation };

const weatherStore = memoryStore<Weather>();
const newsStore = memoryStore<readonly NewsItem[]>();
const alertStore = memoryStore<readonly Alert[]>();
const staysStore = memoryStore<readonly LiveStay[]>();
const travelStore = memoryStore<readonly TransitHub[]>();
const helpPointsStore = memoryStore<readonly LiveHelpPoint[]>();
const amenitiesStore = memoryStore<readonly PublicAmenity[]>();
const riverStore = memoryStore<readonly RiverReading[]>();
const cultureStores: Record<
  CultureLocale,
  ReturnType<typeof memoryStore<readonly CultureArticle[]>>
> = {
  en: memoryStore<readonly CultureArticle[]>(),
  te: memoryStore<readonly CultureArticle[]>(),
  hi: memoryStore<readonly CultureArticle[]>(),
};
const landmarkStores: Record<
  CultureLocale,
  ReturnType<typeof memoryStore<readonly LandmarkCard[]>>
> = {
  en: memoryStore<readonly LandmarkCard[]>(),
  te: memoryStore<readonly LandmarkCard[]>(),
  hi: memoryStore<readonly LandmarkCard[]>(),
};

export interface Env {
  ASSETS?: Fetcher;
  GROUP_LOCATION?: DurableObjectNamespace;
  /** Optional R2 bucket holding the large map archive (a whole country). Falls back to the static file. */
  MAP_TILES?: R2Bucket;
  LOCAL_SYNTHETIC_DEMO?: string;
  /** Public Google OAuth client ID. Set only where Google sign-in is switched on (staging first). */
  GOOGLE_CLIENT_ID?: string;
  /** Set to `enabled` only where the map may ask for the device position (staging). Off elsewhere. */
  DEVICE_LOCATION?: string;
  /** Worker secret that signs the sign-in cookie. Without it the person is signed in for one page view only. */
  SESSION_SECRET?: string;
  /** Optional Workers rate-limit binding for /api/auth/*; without it a per-isolate limiter applies. */
  AUTH_RATE_LIMIT?: RateLimitBinding;
  /** Optional Workers rate-limit binding for /api/v1/* (groups, messages, partners); per-isolate fallback. */
  API_RATE_LIMIT?: RateLimitBinding;
  /** Optional Workers rate-limit binding for SOS reports; per-isolate fallback. */
  SOS_RATE_LIMIT?: RateLimitBinding;
  /** D1 database (sessions, consent, groups, SOS). Created and bound by an owner; absent means no storage. */
  DB?: D1Database;
  /** Kill switches. A feature is on only when its variable is exactly `enabled` (see src/flags.ts). */
  FLAG_GROUPS?: string;
  /** Ready-made group messages (ADR 0023); needs FLAG_GROUPS and migration 0015. */
  FLAG_GROUP_MESSAGES?: string;
  /** Chat rooms: directory and the one-room rule (ADR 0025); needs migration 0019. */
  FLAG_CHAT_ROOMS?: string;
  /** Typed chat in rooms, reports and lockouts (ADR 0025 amendment); needs FLAG_CHAT_ROOMS and migration 0020. */
  FLAG_CHAT_MESSAGES?: string;
  /** ISO date when chat messages are deleted (event end plus about a month). Unset: 30 days after posting. */
  ROOM_MESSAGES_PURGE_AT?: string;
  /** Live group room (ADR 0017); needs FLAG_GROUPS too. */
  FLAG_GROUP_LOCATION?: string;
  /** SOS reports (ADR 0015): on only when exactly `enabled` AND a responder below is set. */
  FLAG_SOS?: string;
  /** https webhook that receives each SOS (Worker secret). Who receives it is the Lead's decision. */
  SOS_RESPONDER_URL?: string;
  /** HMAC key for the `json` format, 32+ characters (Worker secret). */
  SOS_RESPONDER_SECRET?: string;
  /** `json` (signed, default) or `text` (chat incoming-webhook shape). */
  SOS_RESPONDER_FORMAT?: string;
  FLAG_CROWD?: string;
  /** App-open counters for the staff dashboard (ADR 0018). */
  FLAG_METRICS?: string;
  /** Partners: priests and volunteers (ADR 0019). */
  FLAG_PARTNERS?: string;
  /** Partner phone notifications (ADR 0020): on only when exactly `enabled`, and needs the key below. */
  FLAG_PARTNER_PUSH?: string;
  /** Public browser push key (not a secret). The matching private key lives only on the admin Worker. */
  VAPID_PUBLIC_KEY?: string;
  /** Live weather for the Home strip (OQ-049): on only when exactly `enabled` and the agent below is set. */
  FLAG_WEATHER?: string;
  /** Identifying agent MET Norway requires: a domain and a contact, chosen by the owner. */
  WEATHER_USER_AGENT?: string;
  /** NDMA SACHET warnings (OQ-051): on only when exactly `enabled`. Shown on Safety notices, Home and Conditions. */
  FLAG_ALERTS?: string;
  /** Official river gauge readings (OQ-053): on only when exactly `enabled` and the feed address below is set. */
  FLAG_RIVER?: string;
  /** https address of the JSON feed of Rajahmundry and Dowleswaram gauge readings, chosen by the owner. */
  RIVER_FEED_URL?: string;
  /** OpenStreetMap stay list (OQ-054): on only when exactly `enabled`. */
  FLAG_STAYS?: string;
  /** OpenStreetMap stations, bus stands and airport (OQ-054): on only when exactly `enabled`. */
  FLAG_TRAVEL?: string;
  /** OpenStreetMap hospitals and police stations (OQ-054): on only when exactly `enabled`. */
  FLAG_HELP_POINTS?: string;
  /** Wikipedia culture summaries (OQ-054): on only when exactly `enabled`. */
  FLAG_CULTURE?: string;
  /** Worker secret: the bearer token that may report crowd levels. Without it the ingest route answers 503. */
  CROWD_INGEST_TOKEN?: string;
  /** Google Sheets CMS sync: service-account JSON and the sheet id to read curated content from. */
  GOOGLE_SA_JSON?: string;
  GOOGLE_SHEET_ID?: string;
  /** Machine translation for curated strings (not started by anything yet); needs an API key and a billing account. */
  GOOGLE_TRANSLATE_API_KEY?: string;
  /** Official YouTube videos (FLAG_YOUTUBE) synced from the playlist by the CMS job. */
  FLAG_YOUTUBE?: string;
  YOUTUBE_API_KEY?: string;
  OFFICIAL_PLAYLIST_ID?: string;
}

/** The daily retention sweep's schedule; every other cron string runs a content job instead. */
const RETENTION_CRON = '30 3 * * *';

/** Vite output: the file name carries a hash of the content, so a name never changes meaning. */
const VERSIONED_ASSET = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(?:js|mjs|css)$/;
const IMMUTABLE = 'public, max-age=31536000, immutable';

/** Lets browsers keep a versioned build file without asking again. Failures are never marked. */
async function serveAsset(request: Request, assets: Fetcher): Promise<Response> {
  const response = await assets.fetch(request);
  const found = response.status === 200 || response.status === 304;
  if (!found || !VERSIONED_ASSET.test(new URL(request.url).pathname)) return response;
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', IMMUTABLE);
  return new Response(response.body, { status: response.status, headers });
}

/** The SOS receiver set for this environment; none means the SOS route refuses reports. */
function sosResponderDeps(env: Env): { sosResponder?: SosResponder } {
  const config = sosResponderConfig(env);
  return config === null ? {} : { sosResponder: sosResponder(config) };
}

function repositoryFor(env: Env): Repository | undefined {
  return env.DB === undefined ? undefined : d1Repository(env.DB);
}

async function route(request: Request, env: Env): Promise<Response> {
  if (new URL(request.url).pathname.startsWith(V1_PREFIX)) {
    return handleV1(request, {
      env,
      repo: repositoryFor(env),
      sessionSecret: env.SESSION_SECRET,
      crowdIngestToken: env.CROWD_INGEST_TOKEN,
      groupLocation: env.GROUP_LOCATION,
      googleClientId: env.GOOGLE_CLIENT_ID,
      ...(env.API_RATE_LIMIT === undefined
        ? {}
        : { limiter: bindingRateLimiter(env.API_RATE_LIMIT) }),
      ...(env.SOS_RATE_LIMIT === undefined
        ? {}
        : { sosLimiter: bindingRateLimiter(env.SOS_RATE_LIMIT) }),
      ...sosResponderDeps(env),
    });
  }

  if (new URL(request.url).pathname.startsWith(AUTH_PREFIX)) {
    const repo = repositoryFor(env);
    return handleAuth(request, {
      clientId: env.GOOGLE_CLIENT_ID,
      sessionSecret: env.SESSION_SECRET,
      ...(repo === undefined ? {} : { repo }),
      ...(env.AUTH_RATE_LIMIT === undefined
        ? {}
        : { limiter: bindingRateLimiter(env.AUTH_RATE_LIMIT) }),
    });
  }

  // CMS public reads: verified notices, timetables and darshan slots written by the Google Sheet sync,
  // and the optional official YouTube list. Nothing here writes. The only staff view is the read-only
  // /api/health on the Access-protected admin Worker; notices come from the Sheet alone (OQ-058).
  const cmsPath = new URL(request.url).pathname;
  if (cmsPath === '/api/public/videos' || cmsPath.startsWith('/api/public/cms/')) {
    const cms = await handlePublicCms(request, env);
    if (cms !== null) return cms;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const { pathname, hostname } = new URL(request.url);

  if (pathname === '/healthz') {
    return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
  }

  // This fixture is opt-in for loopback development and has no production binding.
  // It contains invented examples only and never accepts or stores user input.
  if (pathname === '/api/demo/events') {
    if (
      env.LOCAL_SYNTHETIC_DEMO !== 'enabled' ||
      (hostname !== '127.0.0.1' && hostname !== 'localhost')
    ) {
      return new Response('Not Found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    return Response.json(
      {
        synthetic: true,
        source: 'local-mock',
        events: [
          {
            code: 'M1',
            category: 'prepare',
            title: {
              te: 'నమూనా ప్రయాణ సన్నాహం',
              en: 'Mock preparation example',
              hi: 'तैयारी का नमूना',
            },
            detail: {
              te: 'స్థానిక పరీక్ష కోసం కల్పించిన ఉదాహరణ. నిజమైన తేదీ లేదా స్థలం కాదు.',
              en: 'Invented for local testing. No real date or venue.',
              hi: 'स्थानीय परीक्षण के लिए काल्पनिक उदाहरण। कोई वास्तविक तारीख या स्थान नहीं।',
            },
          },
          {
            code: 'M2',
            category: 'reflect',
            title: { te: 'నమూనా విశ్రాంతి', en: 'Mock rest example', hi: 'विश्राम का नमूना' },
            detail: {
              te: 'నిజమైన సేవ లేదా కార్యక్రమం కాదు.',
              en: 'Not a real service or event.',
              hi: 'यह कोई वास्तविक सेवा या कार्यक्रम नहीं है।',
            },
          },
        ],
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (pathname === PUBLIC_INFORMATION_PATH) {
    return handlePublicInformation(new URL(request.url));
  }

  if (pathname === PUBLIC_WEATHER_PATH) {
    return handlePublicWeather(new URL(request.url), env, undefined, weatherStore);
  }

  if (pathname === PUBLIC_ALERTS_PATH) {
    return handlePublicAlerts(new URL(request.url), env, undefined, alertStore);
  }

  if (pathname === PUBLIC_NEWS_PATH) {
    return handlePublicNews(new URL(request.url), undefined, undefined, newsStore);
  }

  if (pathname === PUBLIC_RIVER_PATH) {
    return handlePublicRiver(
      new URL(request.url),
      env,
      undefined,
      riverStore,
      undefined,
      env.DB ?? null,
    );
  }

  if (pathname === PUBLIC_CULTURE_PATH) {
    return envFlags(env).isEnabled('culture')
      ? handlePublicCulture(new URL(request.url), undefined, cultureStores)
      : publicError('CONTENT_UNAVAILABLE', 404);
  }

  if (pathname === PUBLIC_LANDMARKS_PATH) {
    return envFlags(env).isEnabled('culture')
      ? handlePublicLandmarks(new URL(request.url), undefined, landmarkStores)
      : publicError('CONTENT_UNAVAILABLE', 404);
  }

  if (pathname === PUBLIC_MEDIA_PATH) {
    return envFlags(env).isEnabled('culture')
      ? handlePublicMedia(new URL(request.url))
      : publicError('CONTENT_UNAVAILABLE', 404);
  }

  if (pathname === PUBLIC_STAYS_PATH) {
    // Off: nothing is asked of the map server and the screen shows no list.
    return envFlags(env).isEnabled('stays')
      ? handlePublicStays(new URL(request.url), undefined, staysStore)
      : publicError('CONTENT_UNAVAILABLE', 404);
  }

  if (pathname === PUBLIC_TRAVEL_PATH) {
    return envFlags(env).isEnabled('travel')
      ? handlePublicTravel(new URL(request.url), undefined, travelStore)
      : publicError('CONTENT_UNAVAILABLE', 404);
  }

  if (pathname === PUBLIC_HELP_POINTS_PATH) {
    return envFlags(env).isEnabled('help-points')
      ? handlePublicHelpPoints(new URL(request.url), undefined, helpPointsStore)
      : publicError('CONTENT_UNAVAILABLE', 404);
  }

  if (pathname === PUBLIC_AMENITIES_PATH) {
    return envFlags(env).isEnabled('help-points')
      ? handlePublicAmenities(new URL(request.url), undefined, amenitiesStore)
      : publicError('CONTENT_UNAVAILABLE', 404);
  }

  if (pathname.startsWith(PUBLIC_CONTENT_PREFIX)) {
    return handlePublicContent(new URL(request.url));
  }

  if (pathname === MAP_ARCHIVE_PATH && env.ASSETS) {
    return handleMapArchive(request, env.ASSETS, env.MAP_TILES);
  }

  // Retina sprites are named like `light@2x.json`; asking for the canonical `%40` form avoids a
  // redirect round trip from static-asset serving.
  if (pathname.startsWith('/maps/sprites/') && pathname.includes('@') && env.ASSETS) {
    const canonical = new URL(request.url);
    canonical.pathname = pathname.replaceAll('@', '%40');
    return env.ASSETS.fetch(new Request(canonical, request));
  }

  // Unmatched API paths are answered here and never fall through to static-asset lookup.
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return new Response('Not Found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  if (env.ASSETS) {
    return serveAsset(request, env.ASSETS);
  }
  return new Response('Not Found', { status: 404 });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const googleSignIn = env.GOOGLE_CLIENT_ID !== undefined && env.GOOGLE_CLIENT_ID !== '';
    const deviceLocation = env.DEVICE_LOCATION === 'enabled';
    const youtube = envFlags(env).isEnabled('youtube');
    return withSecurityHeaders(await route(request, env), googleSignIn, deviceLocation, youtube);
  },
  /**
   * Cron dispatch by schedule string (see wrangler.toml):
   * `30 3 * * *` retention sweep (ended groups and their first names; partners one year after the event);
   * the every-15-minutes schedule is the one schedule for all content jobs (Workers Free allows 5 cron schedules per account):
   * every run syncs Sheets notices; on the hour (UTC) it also syncs Sheets timetables; every sixth hour
   * it also refreshes the official YouTube playlist; with FLAG_RIVER on and no RIVER_FEED_URL it syncs
   * the river gauge tab every run. Each job is off or a no-op without its flag or
   * secrets, and one failing job never stops the others.
   */
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    if (controller.cron === RETENTION_CRON) {
      const repo = repositoryFor(env);
      if (repo === undefined) return;
      const now = new Date().toISOString();
      await repo.purgeEndedGroups(now);
      await repo.purgePartners(now, PARTNER_RETENTION_ENDS_AT);
      return;
    }
    const sheetsConfigured =
      (env.GOOGLE_SHEET_ID ?? '').trim() !== '' && (env.GOOGLE_SA_JSON ?? '').trim() !== '';
    const jobs: Promise<unknown>[] = [];
    // Group messages last 24 hours (ADR 0023). Only where the feature, and so its table, exists.
    const store = repositoryFor(env);
    if (env.FLAG_GROUP_MESSAGES === 'enabled' && store !== undefined) {
      jobs.push(store.purgeExpiredNotices(new Date().toISOString()));
    }
    // Room places end after three days (ADR 0025). Only where the feature, and so its table, exists.
    if (env.FLAG_CHAT_ROOMS === 'enabled' && store !== undefined) {
      jobs.push(store.purgeExpiredRoomMembers(new Date().toISOString()));
    }
    // Chat messages, reports and cases are deleted at their purge date (ADR 0025 amendment).
    if (env.FLAG_CHAT_MESSAGES === 'enabled' && store !== undefined) {
      jobs.push(store.purgeChat(new Date().toISOString()));
    }
    const at = new Date(controller.scheduledTime);
    const onTheHour = at.getUTCMinutes() === 0;
    if (sheetsConfigured) jobs.push(syncNoticesFromSheets(env));
    if (sheetsConfigured && onTheHour) jobs.push(syncTimetablesFromSheets(env));
    if (onTheHour && at.getUTCHours() % 6 === 0) jobs.push(syncYouTubePlaylist(env));
    // SOS reports nobody has acknowledged are sent to the responder again (ADR 0015 escalation).
    const sosConfig = sosResponderConfig(env);
    if (envFlags(env).isEnabled('sos') && sosConfig !== null && store !== undefined) {
      jobs.push(remindUnacknowledgedSos(store, sosResponder(sosConfig), at.getTime()));
    }
    // River gauge tab, only where the river is switched on and no feed address replaces the Sheet.
    if (sheetsConfigured && envFlags(env).isEnabled('river') && !validFeedUrl(env.RIVER_FEED_URL)) {
      jobs.push(syncRiverFromSheets(env));
    }
    await Promise.allSettled(jobs);
  },
} satisfies ExportedHandler<Env>;
