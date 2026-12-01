function decision(id, intent, topic, targetSubject = 'UNKNOWN', needsContext = false, needsClarification = false) {
  return { id, intent, topic, targetSubject, needsContext, needsClarification };
}

// Anchored phrases keep reported speech and unresolved compound requests out of action rules.
const stop = /^(?:(?:لو سمحت|بالله) )?(?:براكة|بركة|براكه|يكفي|(?:توقف|توقفي|وقف|وقفي)(?: توة)?|(?:برة |برا )?(?:اسكت|اسكتي)|(?:توقف|توقفي|كف|كفي) عن (?:الكلام|اللعب|الغناء)|(?:حبس|وقف|اوقف|اوقفي) (?:تشغيل )?(?:اللعب|الموسيقى|الغناء|الفيديو|الصوت)|ما عادش (?:تحكي|تكمل))$/u;
const postponement = /^(?:توة لا|لا , توة|موش توة|مش توة|ليس الان|خليها لوقت اخر)$/u;
const contextualAnswer = /^(?:اي|نعم|لا|كلا|بالطبيعة|اكيد|بالتاكيد|صحيح|يمكن|ممكن|ربما|ما نعرفش|ما عنديش فكرة|لا اعرف|لا ادري)$/u;
const greeting = /^(?:السلام عليكم|عسلامة|اهلا|مرحبا|صباح الخير|مساء الخير)(?: يا روبي)?$/u;
const goodbye = /^(?:بسلامة|بالسلامة|مع السلامة|الى اللقاء|تصبح على خير)(?: يا روبي)?$/u;
const knowledgeQuestion = /^(?:علاش السماء زرقاء|علاش السما زرقا|لماذا السماء زرقاء|شنوة (?:هو )?القمر|ما هو القمر|قداش عدد الكواكب|كم عدد الكواكب|كيفاش ينزل المطر)$/u;
const otherQuestion = /^(?:كيف حالك|شنوة اسمك|ما اسمك|اش تعمل|وين روبي|اين روبي)$/u;
const socialQuestion = /^(?:كيف حالك|شنوة اسمك|ما اسمك|اش تعمل)$/u;
const markedQuestion = /^(?:علاش|لماذا|هل|كيفاش|كيف|قداش|كم|وين|اين|شنوة) (?:\p{Script=Arabic}+ )+\?$/u;

const activities = [
  { topic: 'PLAY', request: /^(?:نحب نلعب|اريد اللعب|خلينا نلعب|يلا نلعب|العب معايا)$/u, refusal: /^(?:انا )?(?:ما نحبش نلعب|لا اريد اللعب)$/u },
  { topic: 'STORY', request: /^(?:نحب نسمع حكاية|احكيلي حكاية|اريد سماع قصة|احك لي قصة)$/u, refusal: /^(?:انا )?(?:ما نحبش نسمع حكاية|مانحبش نسمع حكاية|لا اريد سماع قصة)$/u },
  { topic: 'LEARNING', request: /^(?:نحب نتعلم الحساب|اريد تعلم الحساب|علمني الحساب)$/u, refusal: /^(?:انا )?(?:ما نحبش نتعلم الحساب|مانحبش نتعلم الحساب|لا اريد تعلم الحساب)$/u },
];

export function matchRule(analysis) {
  const { normalizedText, assertion, subject, ambiguity, negationDetected, temporalQualifier } = analysis;
  const text = normalizedText.replace(/(?: [!.])+$/u, '');
  if (stop.test(text)) return decision('explicit-stop', 'STOP', 'UNKNOWN', 'OTHER');

  if (postponement.test(text)) return decision('explicit-postponement', 'POSTPONE', 'UNKNOWN', 'UNKNOWN', true);
  const delayed = text.match(/^(.+) (?:اما|لكن|ولكن) (?:مش توة|مش الان|ليس الان|توة لا)$/u);
  if (delayed) {
    const activity = activities.find(({ request }) => request.test(delayed[1]));
    if (activity) return decision('activity-postponement', 'POSTPONE', activity.topic, 'SELF');
  }

  const question = text.replace(/ \?$/u, '');
  if (knowledgeQuestion.test(question)) return decision('knowledge-question', 'ASK_QUESTION', 'GENERAL_KNOWLEDGE');
  if (otherQuestion.test(question)) return decision('explicit-question', 'ASK_QUESTION', socialQuestion.test(question) ? 'SOCIAL' : 'OTHER');
  if (markedQuestion.test(text)) return decision('marked-interrogative', 'ASK_QUESTION', 'UNKNOWN');
  if (greeting.test(text)) return decision('explicit-greeting', 'GREETING', 'SOCIAL');
  if (goodbye.test(text)) return decision('explicit-goodbye', 'GOODBYE', 'SOCIAL');

  if (ambiguity) return null;
  if (contextualAnswer.test(text)) return decision('short-answer', 'ANSWER', 'UNKNOWN', subject, true);
  for (const activity of activities) {
    if (activity.refusal.test(text) && subject !== 'OTHER') {
      return decision('explicit-self-refusal', 'REFUSE', activity.topic, 'SELF');
    }
    if (!negationDetected && temporalQualifier === null && subject !== 'OTHER' && activity.request.test(text)) {
      return decision('explicit-activity-request', 'REQUEST_ACTIVITY', activity.topic, 'SELF');
    }
  }

  if (assertion === 'REFUSAL' && subject === 'OTHER') {
    return decision('third-person-report', 'SHARE_INFORMATION', /(?:^| )(?:يلعب|تلعب|اللعب)$/.test(text) ? 'PLAY' : 'UNKNOWN', 'OTHER');
  }
  if (assertion === 'REFUSAL' && subject === 'SELF') {
    return decision('self-refusal', 'REFUSE', 'UNKNOWN', 'SELF', true);
  }
  if (assertion === 'NEGATION' && /^(?:انا|هو|هي) /u.test(text) && subject !== 'UNKNOWN') {
    return decision('explicit-negative-statement', 'SHARE_INFORMATION', 'UNKNOWN', subject);
  }
  return null;
}
