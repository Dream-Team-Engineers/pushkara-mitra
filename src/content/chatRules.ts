/**
 * Rules for typed chat lines (ADR 0025). Plain text only, short, no links, no phone numbers, no
 * e-mail addresses, and no words from the block lists. A refusal never says which rule fired, so
 * the rules cannot be probed. NEEDS REVIEW (OQ-088): the word lists are a starter set; native
 * readers (GKM Raju for Telugu and Hindi) must extend and approve them before any public release.
 */

export const CHAT_MESSAGE_MAX = 300;

/** Repeated letters count once, so "biiiitch" and "bitch" match the same entry. */
const squeeze = (text: string): string => text.replaceAll(/([a-z])\1+/g, '$1');

/** Whole words, matched after letters are folded (case, look-alike digits and symbols, repeats). */
const LATIN_WORDS_RAW: readonly string[] = [
  // English
  'fuck',
  'fucker',
  'fucking',
  'shit',
  'bitch',
  'bastard',
  'asshole',
  'dick',
  'pussy',
  'slut',
  'whore',
  'cunt',
  'wanker',
  'retard',
  'nigger',
  // Hindi and Urdu, Latin spelling
  'madarchod',
  'behenchod',
  'bhenchod',
  'bhosdike',
  'bhosdi',
  'chutiya',
  'chutiye',
  'gandu',
  'gaandu',
  'harami',
  'haramzada',
  'haramkhor',
  'randi',
  'lund',
  'gaand',

  'kamina',
  // Telugu, Latin spelling
  'lanja',
  'lanjakoduku',
  'lanjakodaka',
  'dengu',
  'dengey',
  'pooku',

  'erripuka',
  'nakodaka',
  'nakoduku',
  'thutta',

  'modda',
];
const LATIN_WORDS: ReadonlySet<string> = new Set(LATIN_WORDS_RAW.map((w) => squeeze(w)));

/** Stems that are blocked anywhere inside a word (long enough not to catch ordinary words). */
const LATIN_STEMS_RAW: readonly string[] = [
  'fuck',
  'motherfuck',
  'madarchod',
  'behenchod',
  'bhenchod',
  'bhosd',
  'chutiy',
  'lanjak',
  'harami',
  'asshole',
  'bitch',
  'bastard',
  'cunt',
  'whore',
];
const LATIN_STEMS: readonly string[] = LATIN_STEMS_RAW.map((w) => squeeze(w));

/** Telugu and Hindi script: blocked anywhere inside the text. */
const SCRIPT_STEMS: readonly string[] = [
  'లంజ',
  'దెంగు',
  'పూకు',

  'ఎర్రిపు',
  'నాకొడ',

  'मादरचोद',
  'बहनचोद',
  'भोसड़ी',
  'भोसडी',
  'चूतिया',
  'चुतिया',
  'गांडू',
  'हरामी',
  'रंडी',

  'कमीना',
];

const LOOKALIKE: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
};

const INDIC_DIGITS = /[\u0C66-\u0C6F\u0966-\u096F]/g;

function asciiDigits(text: string): string {
  return text.replaceAll(INDIC_DIGITS, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x0c66 && code <= 0x0c6f ? code - 0x0c66 : code - 0x0966);
  });
}

/** Lower case, look-alikes folded, accents and zero-width marks removed, repeats squeezed to one. */
function fold(text: string): string {
  const plain = text
    .normalize('NFKD')
    .replaceAll(/[\u0300-\u036f\u200b-\u200f\u2060\ufeff]/g, '')
    .toLowerCase();
  let out = '';
  for (const char of plain) out += LOOKALIKE[char] ?? char;
  return squeeze(out);
}

const LINK =
  /https?:|www\.|\b[a-z0-9-]{2,}\s?\.\s?(?:com|in|org|net|co|io|me|app|xyz|link|ly|gl|be)\b|\b(?:t|wa)\.me\b|\bdot\s?com\b/i;
const EMAIL = /[^\s@]+\s?@\s?[^\s@]+\s?\.\s?[a-z]{2,}/i;
const PHONE = /(?:\d[\s\-.()+]*){7,}/;

export type ChatCheck = { readonly ok: true; readonly text: string } | { readonly ok: false };

/** Cleans a typed line and says whether it may be posted. */
export function checkChatText(raw: unknown): ChatCheck {
  if (typeof raw !== 'string') return { ok: false };
  const text = raw
    .normalize('NFC')
    .replaceAll(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
  let length = 0;
  for (const char of text) if (char !== '') length++;
  if (length === 0 || length > CHAT_MESSAGE_MAX) return { ok: false };
  // Plain text only: no control characters.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(text)) return { ok: false };
  const digits = asciiDigits(text);
  if (LINK.test(text) || EMAIL.test(text) || PHONE.test(digits)) return { ok: false };
  const folded = fold(text);
  for (const stem of SCRIPT_STEMS) if (text.includes(stem)) return { ok: false };
  const words = folded.split(/[^a-z]+/).filter((w) => w !== '');
  for (const word of words) {
    if (LATIN_WORDS.has(word)) return { ok: false };
    for (const stem of LATIN_STEMS) if (word.includes(stem)) return { ok: false };
  }
  // Letters spaced apart to dodge the lists ("f u c k"): join single letters and look again.
  const spaced = folded.replaceAll(/\b([a-z])(?:\s+([a-z]))+\b/g, (run) =>
    run.replaceAll(/\s+/g, ''),
  );
  for (const word of spaced.split(/[^a-z]+/)) {
    if (LATIN_WORDS.has(word)) return { ok: false };
    for (const stem of LATIN_STEMS) if (word.includes(stem)) return { ok: false };
  }
  return { ok: true, text };
}
