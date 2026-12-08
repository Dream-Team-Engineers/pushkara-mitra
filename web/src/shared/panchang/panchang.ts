import type { Locale } from '../i18n/i18n';

/**
 * Pure TypeScript, zero-dependency, 100% offline Panchangam & Sun calculator for
 * Rajamahendravaram (17.0005 N, 81.8040 E, Asia/Kolkata IST).
 *
 * Uses Jean Meeus solar/lunar algorithms with Lahiri (Chitra Paksha) ayanamsa.
 * Official Pushkara Snanam muhurthams must come from Endowments / District Administration,
 * never from astronomical calculation alone.
 */
export const RAJAHMUNDRY_LAT = 17.0005;
export const RAJAHMUNDRY_LON = 81.804;
const IST_OFFSET_MIN = 330;
const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export interface TimeWindow {
  readonly start: string;
  readonly end: string;
}

export interface PanchangDay {
  readonly dateIso: string;
  readonly sunrise: string;
  readonly sunset: string;
  readonly vara: string;
  readonly paksha: string;
  readonly tithi: string;
  readonly nakshatra: string;
  readonly yoga: string;
  readonly karana: string;
  readonly rahuKalam: TimeWindow;
  readonly yamaganda: TimeWindow;
  readonly gulika: TimeWindow;
  readonly brahmaMuhurta: TimeWindow;
  readonly abhijit: TimeWindow;
}

type Tri = readonly [string, string, string]; // [en, te, hi]

const VARA: readonly Tri[] = [
  ['Sunday', 'ఆదివారం', 'रविवार'],
  ['Monday', 'సోమవారం', 'सोमवार'],
  ['Tuesday', 'మంగళవారం', 'मंगलवार'],
  ['Wednesday', 'బుధవారం', 'बुधवार'],
  ['Thursday', 'గురువారం', 'गुरुवार'],
  ['Friday', 'శుక్రవారం', 'शुक्रवार'],
  ['Saturday', 'శనివారం', 'शनिवार'],
];

const PAKSHA: readonly [Tri, Tri] = [
  ['Shukla Paksha', 'శుక్ల పక్షం', 'शुक्ल पक्ष'],
  ['Krishna Paksha', 'కృష్ణ పక్షం', 'कृष्ण पक्ष'],
];

const TITHI_NAMES: readonly Tri[] = [
  ['Pratipada', 'పాడ్యమి', 'प्रतिपदा'],
  ['Dwitiya', 'విదియ', 'द्वितीया'],
  ['Tritiya', 'తదియ', 'तृतीया'],
  ['Chaturthi', 'చవితి', 'चतुर्थी'],
  ['Panchami', 'పంచమి', 'पंचमी'],
  ['Shashthi', 'షష్ఠి', 'षष्ठी'],
  ['Saptami', 'సప్తమి', 'सप्तमी'],
  ['Ashtami', 'అష్టమి', 'अष्टमी'],
  ['Navami', 'నవమి', 'नवमी'],
  ['Dashami', 'దశమి', 'दशमी'],
  ['Ekadashi', 'ఏకాదశి', 'एकादशी'],
  ['Dwadashi', 'ద్వాదశి', 'द्वादशी'],
  ['Trayodashi', 'త్రయోదశి', 'त्रयोदशी'],
  ['Chaturdashi', 'చతుర్దశి', 'चतुर्दशी'],
  ['Purnima', 'పూర్ణిమ', 'पूर्णिमा'],
  ['Amavasya', 'అమావాస్య', 'अमावस्या'],
];

const NAKSHATRA_NAMES: readonly Tri[] = [
  ['Ashwini', 'అశ్విని', 'अश्विनी'],
  ['Bharani', 'భరణి', 'भरणी'],
  ['Krittika', 'కృత్తిక', 'कृत्तिका'],
  ['Rohini', 'రోహిణి', 'रोहिणी'],
  ['Mrigashira', 'మృగశిర', 'मृगशिरा'],
  ['Ardra', 'ఆరుద్ర', 'आर्द्रा'],
  ['Punarvasu', 'పునర్వసు', 'पुनर्वसु'],
  ['Pushya', 'పుష్యమి', 'पुष्य'],
  ['Ashlesha', 'ఆశ్లేష', 'आश्लेषा'],
  ['Magha', 'మఘ', 'मघा'],
  ['Purva Phalguni', 'పుబ్బ', 'पूर्व फाल्गुनी'],
  ['Uttara Phalguni', 'ఉత్తర', 'उत्तर फाल्गुनी'],
  ['Hasta', 'హస్త', 'हस्त'],
  ['Chitra', 'చిత్త', 'चित्रा'],
  ['Swati', 'స్వాతి', 'स्वाति'],
  ['Vishakha', 'విశాఖ', 'विशाखा'],
  ['Anuradha', 'అనూరాధ', 'अनुराधा'],
  ['Jyeshtha', 'జ్యేష్ఠ', 'ज्येष्ठा'],
  ['Mula', 'మూల', 'मूल'],
  ['Purva Ashadha', 'పూర్వాషాఢ', 'पूर्वाषाढ़ा'],
  ['Uttara Ashadha', 'ఉత్తరాషాఢ', 'उत्तराषाढ़ा'],
  ['Shravana', 'శ్రవణం', 'श्रवण'],
  ['Dhanishta', 'ధనిష్ఠ', 'धनिष्ठा'],
  ['Shatabhisha', 'శతభిషం', 'शतभिषा'],
  ['Purva Bhadrapada', 'పూర్వాభాద్ర', 'पूर्व भाद्रपद'],
  ['Uttara Bhadrapada', 'ఉత్తరాభాద్ర', 'उत्तर भाद्रपद'],
  ['Revati', 'రేవతి', 'रेवती'],
];

const YOGA_NAMES: readonly Tri[] = [
  ['Vishkumbha', 'విష్కంభం', 'विष्कुम्भ'],
  ['Priti', 'ప్రీతి', 'प्रीति'],
  ['Ayushman', 'ఆయుష్మాన్', 'आयुष्मान'],
  ['Saubhagya', 'సౌభాగ్యం', 'सौभाग्य'],
  ['Shobhana', 'శోభనం', 'शोभन'],
  ['Atiganda', 'అతిగండం', 'अतिगण्ड'],
  ['Sukarma', 'సుకర్మ', 'सुकर्मा'],
  ['Dhriti', 'ధృతి', 'धृति'],
  ['Shula', 'శూలం', 'शूल'],
  ['Ganda', 'గండం', 'गण्ड'],
  ['Vriddhi', 'వృద్ధి', 'वृद्धि'],
  ['Dhruva', 'ధ్రువం', 'ध्रुव'],
  ['Vyaghata', 'వ్యాఘాతం', 'व्याघात'],
  ['Harshana', 'హర్షణం', 'हर्षण'],
  ['Vajra', 'వజ్రం', 'वज्र'],
  ['Siddhi', 'సిద్ధి', 'सिद्धि'],
  ['Vyatipata', 'వ్యతీపాతం', 'व्यतीपात'],
  ['Variyana', 'వరీయాన్', 'वरीयान'],
  ['Parigha', 'పరిఘం', 'परिघ'],
  ['Shiva', 'శివం', 'शिव'],
  ['Siddha', 'సిద్ధం', 'सिद्ध'],
  ['Sadhya', 'సాధ్యం', 'साध्य'],
  ['Shubha', 'శుభం', 'शुभ'],
  ['Shukla', 'శుక్లం', 'शुक्ल'],
  ['Brahma', 'బ్రహ్మం', 'ब्रह्म'],
  ['Indra', 'ఇంద్రం', 'इन्द्र'],
  ['Vaidhriti', 'వైధృతి', 'वैधृति'],
];

const KARANA_NAMES: readonly Tri[] = [
  ['Bava', 'బవ', 'बव'],
  ['Balava', 'బాలవ', 'बालव'],
  ['Kaulava', 'కౌలవ', 'कौलव'],
  ['Taitila', 'తైతిల', 'तैतिल'],
  ['Garaja', 'గరజ', 'गर'],
  ['Vanija', 'వణిజ', 'वणिज'],
  ['Vishti', 'విష్టి', 'विष्टि'],
  ['Shakuni', 'శకుని', 'शकुनि'],
  ['Chatushpada', 'చతుష్పాద', 'चतुष्पाद'],
  ['Naga', 'నాగ', 'नाग'],
  ['Kimstughna', 'కింస్తుఘ్న', 'किंस्तुघ्न'],
];

function pick(entry: Tri, lang: Locale): string {
  if (lang === 'te') return entry[1];
  if (lang === 'hi') return entry[2];
  return entry[0];
}

function norm360(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

function formatMinutes(totalMinutes: number): string {
  const m = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Julian Day from UTC milliseconds. */
function julianDay(utcMs: number): number {
  return utcMs / 86_400_000 + 2440587.5;
}

/** Tropical solar longitude (deg) and equation of center (Meeus). */
export function solarTropicalLongitude(jd: number): {
  readonly lon: number;
  readonly decl: number;
  readonly eqTimeMin: number;
} {
  const t = (jd - 2451545.0) / 36525.0;
  const l0 = norm360(280.46646 + 36000.76983 * t + 0.0003032 * t * t);
  const m = norm360(357.52911 + 35999.05029 * t - 0.0001537 * t * t);
  const e = 0.016708634 - 0.000042037 * t;
  const mRad = m * DEG;
  const c =
    (1.914602 - 0.004817 * t - 0.000014 * t * t) * Math.sin(mRad) +
    (0.019993 - 0.000101 * t) * Math.sin(2 * mRad) +
    0.000289 * Math.sin(3 * mRad);
  const trueLon = norm360(l0 + c);
  const omega = (125.04 - 1934.136 * t) * DEG;
  const appLon = norm360(trueLon - 0.00569 - 0.00478 * Math.sin(omega));
  const eps0 = 23.439291 - 0.0130042 * t;
  const eps = (eps0 + 0.00256 * Math.cos(omega)) * DEG;
  const decl = Math.asin(Math.sin(eps) * Math.sin(appLon * DEG)) * RAD;

  const y = Math.tan(eps / 2) ** 2;
  const l0Rad = l0 * DEG;
  const eqTimeMin =
    4 *
    RAD *
    (y * Math.sin(2 * l0Rad) -
      2 * e * Math.sin(mRad) +
      4 * e * y * Math.sin(mRad) * Math.cos(2 * l0Rad) -
      0.5 * y * y * Math.sin(4 * l0Rad) -
      1.25 * e * e * Math.sin(2 * mRad));

  return { lon: appLon, decl, eqTimeMin };
}

/** Tropical lunar longitude (deg) using Meeus primary periodic terms (~0.03 deg accuracy). */
export function lunarTropicalLongitude(jd: number): number {
  const t = (jd - 2451545.0) / 36525.0;
  const lp = norm360(
    218.3164477 +
      481267.88123421 * t -
      0.0015786 * t * t +
      (t * t * t) / 538841 -
      (t * t * t * t) / 65194000,
  );
  const d = norm360(297.8501921 + 445267.1114034 * t - 0.0018819 * t * t + (t * t * t) / 545868);
  const m = norm360(357.5291092 + 35999.0502909 * t - 0.0001536 * t * t);
  const mp = norm360(134.9633964 + 477198.8675055 * t + 0.0087414 * t * t + (t * t * t) / 69699);
  const f = norm360(93.272095 + 483202.0175233 * t - 0.0036539 * t * t);

  const e = 1 - 0.002516 * t - 0.0000074 * t * t;
  const terms: readonly [number, number, number, number, number][] = [
    [0, 0, 1, 0, 6288774],
    [2, 0, -1, 0, 1274027],
    [2, 0, 0, 0, 658314],
    [0, 0, 2, 0, 213618],
    [0, 1, 0, 0, -185116],
    [0, 0, 0, 2, -114332],
    [2, 0, -2, 0, 58793],
    [2, -1, -1, 0, 57066],
    [2, 0, 1, 0, 53322],
    [2, -1, 0, 0, 45758],
    [0, 1, -1, 0, -40923],
    [1, 0, 0, 0, -34720],
    [0, 1, 1, 0, -30383],
    [2, 0, 0, -2, 15327],
    [0, 0, 1, 2, -12528],
    [0, 0, 1, -2, 10980],
    [4, 0, -1, 0, 10675],
    [0, 0, 3, 0, 10034],
    [4, 0, -2, 0, 8548],
    [2, 1, -1, 0, -7888],
    [2, 1, 0, 0, -6766],
    [1, 0, -1, 0, -5163],
    [1, 1, 0, 0, 4987],
    [2, -1, 1, 0, 4036],
    [2, 0, 2, 0, 3994],
  ];

  let sumL = 0;
  for (const [cd, cm, cmp, cf, coeff] of terms) {
    const arg = (cd * d + cm * m + cmp * mp + cf * f) * DEG;
    const eFactor = Math.abs(cm) === 1 ? e : Math.abs(cm) === 2 ? e * e : 1;
    sumL += coeff * eFactor * Math.sin(arg);
  }
  return norm360(lp + sumL / 1_000_000);
}

/** Lahiri (Chitra Paksha) ayanamsa in degrees for Julian Day `jd`. */
export function lahiriAyanamsa(jd: number): number {
  const centuries = (jd - 2451545.0) / 36525.0;
  return 23.853056 + (centuries * 5029.0966) / 3600;
}

/** Sunrise and sunset in minutes since midnight IST for the given IST calendar date. */
export function sunTimesIst(
  year: number,
  month: number,
  day: number,
  lat = RAJAHMUNDRY_LAT,
  lon = RAJAHMUNDRY_LON,
): { readonly sunriseMin: number; readonly sunsetMin: number } {
  // Approximate solar noon UTC for the date.
  const noonUtcMs = Date.UTC(year, month - 1, day, 12, 0, 0) - (lon / 15) * 3_600_000;
  const { decl, eqTimeMin } = solarTropicalLongitude(julianDay(noonUtcMs));
  const latRad = lat * DEG;
  const declRad = decl * DEG;
  const cosH =
    (Math.cos(90.833 * DEG) - Math.sin(latRad) * Math.sin(declRad)) /
    (Math.cos(latRad) * Math.cos(declRad));
  const clamped = Math.max(-1, Math.min(1, cosH));
  const haDeg = Math.acos(clamped) * RAD;
  const solarNoonMin = 720 - 4 * lon - eqTimeMin + IST_OFFSET_MIN;
  return {
    sunriseMin: solarNoonMin - 4 * haDeg,
    sunsetMin: solarNoonMin + 4 * haDeg,
  };
}

function karanaIndex(halfTithi: number): number {
  if (halfTithi === 0) return 10; // Kimstughna
  if (halfTithi >= 57) return 7 + (halfTithi - 57); // Shakuni, Chatushpada, Naga
  return (halfTithi - 1) % 7;
}

const RAHU_SEGMENT = [8, 2, 7, 5, 6, 4, 3] as const;
const YAMA_SEGMENT = [5, 4, 3, 2, 1, 7, 6] as const;
const GULIKA_SEGMENT = [7, 6, 5, 4, 3, 2, 1] as const;

function segmentWindow(sunriseMin: number, segmentLen: number, index1Based: number): TimeWindow {
  const start = sunriseMin + (index1Based - 1) * segmentLen;
  return { start: formatMinutes(start), end: formatMinutes(start + segmentLen) };
}

function at<T>(items: readonly T[], index: number, fallback: T): T {
  return items[index] ?? fallback;
}

const DEFAULT_TRI: Tri = ['', '', ''];

/** Computes the full Panchangam for the IST calendar date of `nowMs`. */
/** "17:29" as "5:29 PM". The space does not break, so a time never splits from its AM or PM. */
export function to12Hour(hhmm: string): string {
  const [hours = 0, minutes = 0] = hhmm.split(':').map(Number);
  const hour = hours % 12 === 0 ? 12 : hours % 12;
  return `${String(hour)}:${String(minutes).padStart(2, '0')}\u00a0${hours < 12 ? 'AM' : 'PM'}`;
}

export function computePanchang(nowMs: number, lang: Locale): PanchangDay {
  const ist = new Date(nowMs + IST_OFFSET_MIN * 60_000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const day = ist.getUTCDate();
  const dow = ist.getUTCDay();
  const dateIso = `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const { sunriseMin, sunsetMin } = sunTimesIst(year, month, day);
  // Compute planetary elements at local sunrise (traditional Panchangam anchor).
  const midnightIstInUtc = Date.UTC(year, month - 1, day, 0, 0, 0) - IST_OFFSET_MIN * 60_000;
  const sunriseUtcMs = midnightIstInUtc + sunriseMin * 60_000;
  const jd = julianDay(sunriseUtcMs);

  const ayanamsa = lahiriAyanamsa(jd);
  const sunTrop = solarTropicalLongitude(jd).lon;
  const moonTrop = lunarTropicalLongitude(jd);
  const sunSid = norm360(sunTrop - ayanamsa);
  const moonSid = norm360(moonTrop - ayanamsa);

  const elongation = norm360(moonTrop - sunTrop);
  const tithiNum = Math.floor(elongation / 12); // 0..29
  const pakshaEntry = tithiNum < 15 ? PAKSHA[0] : PAKSHA[1];
  const tithiInPaksha = tithiNum < 15 ? tithiNum : tithiNum - 15;
  const tithiEntry =
    tithiNum === 14
      ? at(TITHI_NAMES, 14, DEFAULT_TRI)
      : tithiNum === 29
        ? at(TITHI_NAMES, 15, DEFAULT_TRI)
        : at(TITHI_NAMES, tithiInPaksha, DEFAULT_TRI);

  const nakIndex = Math.floor(moonSid / (360 / 27)) % 27;
  const yogaIndex = Math.floor(norm360(sunSid + moonSid) / (360 / 27)) % 27;
  const halfTithi = Math.floor(elongation / 6) % 60;
  const karIndex = karanaIndex(halfTithi);

  const dayLen = sunsetMin - sunriseMin;
  const segLen = dayLen / 8;
  const midday = (sunriseMin + sunsetMin) / 2;
  const muhurtaHalf = dayLen / 30;

  return {
    dateIso,
    sunrise: formatMinutes(sunriseMin),
    sunset: formatMinutes(sunsetMin),
    vara: pick(at(VARA, dow, DEFAULT_TRI), lang),
    paksha: pick(pakshaEntry, lang),
    tithi: pick(tithiEntry, lang),
    nakshatra: pick(at(NAKSHATRA_NAMES, nakIndex, DEFAULT_TRI), lang),
    yoga: pick(at(YOGA_NAMES, yogaIndex, DEFAULT_TRI), lang),
    karana: pick(at(KARANA_NAMES, karIndex, DEFAULT_TRI), lang),
    rahuKalam: segmentWindow(sunriseMin, segLen, at(RAHU_SEGMENT, dow, 8)),
    yamaganda: segmentWindow(sunriseMin, segLen, at(YAMA_SEGMENT, dow, 5)),
    gulika: segmentWindow(sunriseMin, segLen, at(GULIKA_SEGMENT, dow, 7)),
    brahmaMuhurta: {
      start: formatMinutes(sunriseMin - 96),
      end: formatMinutes(sunriseMin - 48),
    },
    abhijit: {
      start: formatMinutes(midday - muhurtaHalf),
      end: formatMinutes(midday + muhurtaHalf),
    },
  };
}
