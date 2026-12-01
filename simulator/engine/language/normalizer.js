const spellings = new Map([
  ['ايي', 'اي'], ['اييه', 'اي'], ['موش', 'مش'],
  ['توا', 'توة'], ['توه', 'توة'],
]);

// Only split documented verb and negative-copula forms. Unknown words stay intact.
const attachedNegation = /(^|\s)ما(نحبش|تحبش|يحبش|نحبوش|يحبوش|مشيتش|مشاش|نعرفش|يعرفش|عنديش|قلتاش|قلتش|قالش|فهمتش|فهمش|نجمش|ينجمش|نلعبش|يلعبش|نيش|هوش|هيش|ناش|همش)(?=\s|$)/gu;

export function normalizeTunisian(text) {
  const originalText = typeof text === 'string' ? text : '';
  const normalizedText = originalText
    .normalize('NFC')
    .replace(/[\u064B-\u0652\u0670\u0640]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/ی/gu, 'ي')
    .replace(/ک/gu, 'ك')
    .replace(/،/gu, ',')
    .replace(/؛/gu, ';')
    .replace(/[؟﹖]/gu, '?')
    .replace(/\r\n?|\n/gu, ' ; ')
    .replace(/([,;:!?."«»“”()])/gu, ' $1 ')
    .trim()
    .split(/\s+/u)
    .map((word) => spellings.get(word) ?? word)
    .join(' ')
    .replace(attachedNegation, '$1ما $2')
    // Spaced suffixes are rejoined only after a recognized negative verb.
    .replace(/(^| )ما (نحب|تحب|يحب|مشيت|مشى|نعرف|يعرف|قلت|قال|فهمت|نجم|ينجم|نلعب|يلعب) ش(?= |$)/gu, '$1ما $2ش');
  return { originalText, normalizedText };
}
