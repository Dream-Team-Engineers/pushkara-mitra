import { describe, expect, it } from 'vitest';
import { checkChatText, CHAT_MESSAGE_MAX } from '../../src/content/chatRules';

/** The chat line rules (ADR 0025). The word lists are a starter set that native readers extend (OQ-088). */
describe('chat line rules', () => {
  it('lets ordinary pilgrim talk through, in three languages', () => {
    for (const text of [
      'Leaving Hyderabad at 6 am, two seats free',
      'Anyone going to Kotilingala ghat tomorrow?',
      'London is far, Dickens too. Classic and assignment are fine',
      'రేపు ఉదయం 6 గంటలకు రాజమండ్రి వెళ్తున్నాం',
      'कल सुबह लंदन नहीं, राजमुंदरी जा रहे हैं',
      'Room for 3 people, cost shared',
    ]) {
      expect(checkChatText(text).ok, text).toBe(true);
    }
  });

  it('trims and squeezes spaces, and keeps the text otherwise', () => {
    expect(checkChatText('  hello   there \n friend ')).toEqual({
      ok: true,
      text: 'hello there friend',
    });
  });

  it('refuses links, phone numbers and e-mail addresses in any spelling', () => {
    for (const text of [
      'https://x.y/z',
      'go to www.site.in now',
      'my site is example . com',
      'wa.me/919848012345',
      'ring 98480 12345',
      'ring 9-8-4-8-0-1-2-3-4-5',
      'call ౯౮౪౮౦౧౨౩౪౫',
      'call ९८४८०१२३४५',
      'me at name@mail.com',
      'name @ mail . in',
    ]) {
      expect(checkChatText(text).ok, text).toBe(false);
    }
  });

  it('refuses block-listed words even when disguised, spaced or repeated', () => {
    for (const text of [
      'you fuck',
      'F U C K you',
      'sh1t',
      'biiiitch',
      'b@stard',
      'you are an a$$hole',
      'మాదరచోద్ లంజ',
      'तू रंडी है',
      'madarchod',
    ]) {
      expect(checkChatText(text).ok, text).toBe(false);
    }
  });

  it('refuses empty, over-long and control-character lines, and non-text', () => {
    expect(checkChatText('').ok).toBe(false);
    expect(checkChatText('   ').ok).toBe(false);
    expect(checkChatText('a'.repeat(CHAT_MESSAGE_MAX)).ok).toBe(true);
    expect(checkChatText('a'.repeat(CHAT_MESSAGE_MAX + 1)).ok).toBe(false);
    expect(checkChatText('hi\u0007there').ok).toBe(false);
    expect(checkChatText(42).ok).toBe(false);
    expect(checkChatText(null).ok).toBe(false);
  });
});
