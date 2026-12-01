import { normalizeTunisian } from './normalizer.js';

const subjectPrefix = /^(انا|هو|هي|هم|صاحبي|صاحبتي|اخويا|اختي|بابا|ماما|الولد|البنت) /u;
const negation = /(?:^| )(?:مش|لا|كلا|ليس|لست|ليست|ليسوا|لم|لن|ما (?:نيش|هوش|هيش|ناش|همش|\p{Script=Arabic}+ش))(?= |$)/u;
const reportedSpeech = /(?:^| )(?:قلت|قلتاش|قلتش|قال|قالش|قالت|يقول|سمعت)(?= |$)/u;

function result(assertion, rule, subject = 'UNKNOWN', temporalQualifier = null, ambiguity = false) {
  return { assertion, subject, temporalQualifier, ambiguity, matchedRules: rule ? [rule] : [] };
}

function analyzeClause(clause) {
  const prefix = clause.match(subjectPrefix);
  const subject = prefix ? (prefix[1] === 'انا' ? 'SELF' : 'OTHER') : 'UNKNOWN';
  const predicate = prefix ? clause.slice(prefix[0].length) : clause;
  const withSubject = (assertion, rule, inferred, temporalQualifier = null) => {
    if (subject !== 'UNKNOWN' && inferred !== 'UNKNOWN' && subject !== inferred) {
      return result('UNKNOWN', 'conflicting-subject', 'UNKNOWN', null, true);
    }
    return result(assertion, rule, subject === 'UNKNOWN' ? inferred : subject, temporalQualifier);
  };

  if (/^(?:اي|نعم|بالطبيعة|اكيد|بالتاكيد|صحيح)$/u.test(predicate)) {
    return withSubject('AFFIRMATION', 'affirmative-answer', 'UNKNOWN');
  }
  if (/^(?:لا|كلا)$/u.test(predicate)) {
    return withSubject('NEGATION', 'negative-answer', 'UNKNOWN');
  }
  if (/^(?:ما نعرفش|ما عنديش فكرة|لا اعرف|لا ادري)$/u.test(predicate)) {
    return withSubject('UNKNOWN_ANSWER', 'first-person-unknown-answer', 'SELF');
  }
  if (/^(?:ما يعرفش|لا يعرف)$/u.test(predicate)) {
    return withSubject('UNKNOWN_ANSWER', 'third-person-unknown-answer', 'OTHER');
  }
  if (/^(?:يمكن|ممكن|ربما|مش متاكد|ما نيش متاكد|لست متاكدا|لست متاكدة)$/u.test(predicate)) {
    const inferred = /^(?:ما نيش|لست)/u.test(predicate) ? 'SELF' : 'UNKNOWN';
    return withSubject('UNCERTAINTY', 'uncertainty-marker', inferred);
  }
  if (/^(?:مش توة|مش الان|ليس الان|خليها لوقت اخر)$/u.test(predicate)) {
    return withSubject('POSTPONEMENT', 'postponement-marker', 'UNKNOWN', 'NOT_NOW');
  }
  if (/^(?:ما نحبش|لا اريد|ارفض)(?: (?:نلعب|ناكل|نمشي|نحكي|نقرا|اللعب|الاكل|الذهاب|الكلام|القراءة))?$/u.test(predicate)) {
    return withSubject('REFUSAL', 'first-person-refusal', 'SELF');
  }
  if (/^(?:ما يحبش|لا يريد|ترفض|يرفض)(?: (?:يلعب|ياكل|يمشي|يحكي|يقرا|اللعب|الاكل|الذهاب|الكلام|القراءة))?$/u.test(predicate)) {
    return withSubject('REFUSAL', 'third-person-refusal', predicate.startsWith('ترفض') ? 'UNKNOWN' : 'OTHER');
  }
  if (/^ما تحبش(?: (?:تلعب|تاكل|تمشي|تحكي|تقرا))?$/u.test(predicate)) {
    return subject === 'OTHER'
      ? result('REFUSAL', 'explicit-other-refusal', 'OTHER')
      : result('UNKNOWN', 'ambiguous-person', 'UNKNOWN', null, true);
  }
  if (/^(?:نحب|اريد) (?:نلعب|ناكل|نمشي|نحكي|نقرا|اللعب|الاكل|الذهاب|الكلام|القراءة)$/u.test(predicate)) {
    return withSubject('AFFIRMATION', 'first-person-willingness', 'SELF');
  }
  if (/^(?:ما نيش|ما هوش|ما هيش|ما ناش|ما همش|مش|لست|ليس|ليست)(?: (?:حزين|حزينة|فرحان|فرحانة|تعبان|تعبانة|سعيد|سعيدة|متعب|متعبة))?$/u.test(predicate)) {
    const inferred = /^(?:ما نيش|لست)(?: |$)/u.test(predicate) ? 'SELF' : /^(?:ما هوش|ما هيش|ما همش|ليس|ليست)(?: |$)/u.test(predicate) ? 'OTHER' : 'UNKNOWN';
    return withSubject('NEGATION', 'negative-state', inferred);
  }
  if (/^(?:ما مشيتش|ما مشاش|لم اذهب|لم يذهب|لن اذهب|لن يذهب)(?: (?:اليوم|امس|غدوة|غدا))?$/u.test(predicate)) {
    const inferred = /^(?:لم|لن) اذهب/u.test(predicate) ? 'SELF' : /^(?:ما مشاش|(?:لم|لن) يذهب)/u.test(predicate) ? 'OTHER' : 'UNKNOWN';
    return withSubject('NEGATION', 'negative-movement', inferred);
  }
  return result('UNKNOWN', null);
}

export function analyzeAssertion(text) {
  return analyzeNormalizedAssertion(normalizeTunisian(text).normalizedText);
}

export function analyzeNormalizedAssertion(normalizedText) {
  const negationDetected = negation.test(normalizedText);
  const clauseText = normalizedText.replace(/^[ ,;!?.]+|[ ,;!.]+$/gu, '');
  if (!/[\p{L}\p{N}]/u.test(clauseText)) {
    return { ...result('UNKNOWN', null), negationDetected };
  }
  if (clauseText.includes('?')) {
    return { ...result('UNKNOWN', 'question', 'UNKNOWN', null, true), negationDetected };
  }

  // Check reporting and quotation before splitting, so embedded answers cannot escape scope.
  if (reportedSpeech.test(clauseText) || /["«»“”():]/u.test(clauseText)) {
    return { ...result('UNKNOWN', 'reported-or-quoted-scope', 'UNKNOWN', null, true), negationDetected };
  }
  const parts = clauseText.split(/ +(?:اما|لكن|ولكن|ولا|بل|[,;!.]) +/u);
  const clauses = parts.map(analyzeClause);
  const [first] = clauses;
  if (clauses.length === 1) {
    return { ...first, negationDetected };
  }

  const assertions = new Set(clauses.map(({ assertion }) => assertion));
  const subjects = new Set(clauses.map(({ subject }) => subject));
  const subject = subjects.size === 1 ? first.subject : 'UNKNOWN';
  const matchedRules = [...new Set(clauses.flatMap((clause) => clause.matchedRules))];
  const temporalQualifier = clauses.some((part) => part.temporalQualifier === 'NOT_NOW') ? 'NOT_NOW' : null;
  if (assertions.has('UNKNOWN') || parts.some((part) => !part)) {
    return { ...result('UNKNOWN', null, 'UNKNOWN', null, true), negationDetected, matchedRules: [...matchedRules, 'unresolved-clause'] };
  }
  if (assertions.size > 1 || subjects.size > 1) {
    return { ...result('MIXED', null, subject, temporalQualifier, true), negationDetected, matchedRules: [...matchedRules, 'mixed-clauses'] };
  }
  return { ...first, negationDetected, matchedRules };
}
