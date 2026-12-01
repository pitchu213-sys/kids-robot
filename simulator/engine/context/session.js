import { changesTopic, resolveContext } from './context_resolver.js';
import {
  createLanguagePackRegistry, DEFAULT_LOCALE, LanguagePackRegistry, normalizeLocale, tunisianAdapter, validateAdapter,
} from '../language-packs/index.js';
import { validatePackAnalysis } from '../language-packs/contract.js';
import { createPolicy, limitMessage, requireString, validateTime } from './policy.js';
import { createQuestion } from './question.js';

class ContextSession {
  #state;
  #adapter;
  #policy;
  #mode;
  #registry;
  #epoch = 0;
  #ended = false;
  #promptIds = new Set();

  constructor({ sessionId, participantId, now, locale = DEFAULT_LOCALE, mode = 'FREE_CONVERSATION', adapter, policy, registry }) {
    validateTime(now);
    requireString(sessionId, 'sessionId');
    requireString(participantId, 'participantId');
    requireString(locale, 'locale');
    this.#mode = requireString(mode, 'mode');
    if (registry !== undefined && !(registry instanceof LanguagePackRegistry)) throw new TypeError('Invalid language pack registry');
    this.#registry = registry;
    if (registry || adapter === undefined) {
      const selected = (registry ?? createLanguagePackRegistry()).select(locale, adapter);
      locale = selected.manifest.locale;
      adapter = selected.adapter;
    }
    this.#adapter = validateAdapter(adapter);
    this.#policy = createPolicy(policy);
    this.#state = { sessionId, participantId, locale };
    this.#clear(now);
  }

  get state() {
    return Object.freeze({ ...this.#state });
  }

  #clear(now) {
    const { sessionId, participantId, locale } = this.#state;
    this.#state = {
      sessionId, participantId, locale, mode: this.#mode, currentTopic: 'UNKNOWN', activeActivity: null,
      pendingQuestion: null, lastIntent: null, declinedActivities: Object.freeze([]),
      deferredActivities: Object.freeze([]), recentTurns: Object.freeze([]), updatedAt: now,
    };
    this.#promptIds.clear();
    this.#epoch++;
  }

  #checkTime(now) {
    if (this.#ended) throw new Error('Session has ended');
    validateTime(now, this.#state.updatedAt);
  }

  #advance(now, participantId, locale, adapter) {
    const flags = [];
    if (participantId !== this.#state.participantId) flags.push('PARTICIPANT_CHANGED');
    if (locale !== this.#state.locale || adapter !== this.#adapter) flags.push('LANGUAGE_CHANGED');
    if (now - this.#state.updatedAt >= this.#policy.inactivityTimeoutMs) flags.push('SESSION_EXPIRED');
    if (flags.length) {
      this.#state.participantId = participantId;
      this.#state.locale = locale;
      this.#adapter = adapter;
      this.#clear(now);
    } else if (this.#state.pendingQuestion?.expiresAt <= now) {
      this.#state.pendingQuestion = null;
      flags.push('QUESTION_EXPIRED');
    }
    this.#state.updatedAt = now;
    return flags;
  }

  #record(role, text, now) {
    if (!text) return;
    const message = Object.freeze({ role, text: limitMessage(text, this.#policy.maxStoredCodePoints), at: now });
    this.#state.recentTurns = Object.freeze([...this.#state.recentTurns, message].slice(-this.#policy.maxRecentMessages));
  }

  #recordDisposition(disposition, question, now) {
    const key = disposition === 'declined' ? 'declinedActivities' : 'deferredActivities';
    const record = Object.freeze({ activityId: question.activityId, topic: question.topic, questionId: question.questionId, at: now });
    this.#state[key] = Object.freeze([...this.#state[key], record].slice(-this.#policy.maxActivityHistory));
  }

  registerPrompt(prompt, { now, participantId = this.#state.participantId }) {
    this.#checkTime(now);
    if (participantId !== this.#state.participantId) throw new Error('Prompt participant does not match session participant');
    const question = createQuestion(prompt, now, this.#policy, this.#adapter);
    if (prompt.text !== undefined && typeof prompt.text !== 'string') throw new TypeError('Prompt text must be a string');
    this.#advance(now, participantId, this.#state.locale, this.#adapter);
    if (this.#promptIds.has(question.questionId)) throw new Error('Question ID has already been presented in this session epoch');
    if (this.#promptIds.size >= this.#policy.maxPromptsPerSession) throw new RangeError('Session prompt limit reached');
    this.#promptIds.add(question.questionId);
    const questionRef = Object.freeze({ sessionId: this.#state.sessionId, epoch: this.#epoch, questionId: question.questionId });
    this.#state.pendingQuestion = Object.freeze({ ...question, questionRef });
    if (question.topic !== 'UNKNOWN') this.#state.currentTopic = question.topic;
    this.#record('HOST', prompt.text, now);
    return this.state;
  }

  setActiveActivity(activity, { now, participantId = this.#state.participantId }) {
    this.#checkTime(now);
    if (participantId !== this.#state.participantId) throw new Error('Activity participant does not match session participant');
    const active = activity === null ? null : Object.freeze({
      activityId: requireString(activity.activityId, 'activityId'),
      topic: requireString(activity.topic, 'topic'),
    });
    this.#advance(now, participantId, this.#state.locale, this.#adapter);
    this.#state.activeActivity = active;
    if (active && active.topic !== 'UNKNOWN') {
      this.#state.currentTopic = active.topic;
      if (this.#state.pendingQuestion && this.#state.pendingQuestion.topic !== active.topic) {
        this.#state.pendingQuestion = null;
      }
    }
    return this.state;
  }

  selectLanguagePack(locale, { now }) {
    this.#checkTime(now);
    const registry = this.#registry ?? createLanguagePackRegistry();
    const { manifest, adapter } = registry.select(locale);
    this.#registry = registry;
    this.#advance(now, this.#state.participantId, manifest.locale, adapter);
    return this.state;
  }

  resetSession({ now }) {
    this.#checkTime(now);
    this.#clear(now);
    return this.state;
  }

  processTurn(text, {
    now, participantId = this.#state.participantId, locale = this.#state.locale,
    adapter, questionId, questionRef,
  }) {
    this.#checkTime(now);
    requireString(participantId, 'participantId');
    requireString(locale, 'locale');
    if (questionId !== undefined) requireString(questionId, 'questionId');
    if (questionRef !== undefined && (questionId !== undefined || !questionRef || typeof questionRef !== 'object')) {
      throw new TypeError('Supply one question reference from the pending prompt');
    }
    if (this.#registry) {
      const selected = this.#registry.select(locale, adapter);
      locale = selected.manifest.locale;
      adapter = selected.adapter;
    } else if (adapter === undefined && this.#adapter === tunisianAdapter && locale !== this.#state.locale) {
      const canonical = normalizeLocale(locale);
      // Legacy private-use locale labels keep the explicitly configured input adapter.
      if (!canonical.startsWith(`${DEFAULT_LOCALE}-x-`)) {
        locale = createLanguagePackRegistry().select(canonical).manifest.locale;
      }
    }
    adapter = validateAdapter(adapter === undefined ? this.#adapter : adapter);
    const analysis = adapter.analyze(text);
    const { languageAnalysis, intentClassification, signals } = this.#registry ? validatePackAnalysis(analysis) : analysis;
    const lifecycle = this.#advance(now, participantId, locale, adapter);
    const pending = this.#state.pendingQuestion;
    const staleQuestionId = questionId !== undefined && (this.#epoch !== 1 || questionId !== pending?.questionId);
    const staleQuestionRef = questionRef !== undefined && questionRef !== pending?.questionRef;
    const expiredReference = staleQuestionRef || staleQuestionId;
    const evidence = lifecycle.map((event) => event.toLowerCase().replaceAll('_', '-'));
    const originalText = typeof text === 'string' ? text : '';
    if (expiredReference && !signals.isStop) {
      if (staleQuestionId && lifecycle.includes('PARTICIPANT_CHANGED')) {
        // The legacy call explicitly supplies the new participant for this turn.
        this.#record('PARTICIPANT', originalText, now);
      }
      return {
        languageAnalysis, intentClassification, resolutionStatus: 'UNRESOLVED', resolvedIntent: 'UNKNOWN',
        resolvedTopic: 'UNKNOWN', resolvedAnswer: null, selectedOptionId: null, relatedQuestionId: null,
        relatedQuestionRef: null, evidence: ['stale-question-reference', ...evidence],
        ambiguityFlags: [staleQuestionRef ? 'STALE_QUESTION_REF' : 'STALE_QUESTION_ID'], session: this.state,
      };
    }
    const { consumeQuestion, disposition, ...resolution } = resolveContext(signals, pending, this.#adapter, originalText);
    const standaloneTopicChange = resolution.resolutionStatus === 'NOT_APPLICABLE'
      && changesTopic(signals, this.#state.currentTopic);
    if (consumeQuestion) {
      this.#state.pendingQuestion = null;
    }
    if (disposition) this.#recordDisposition(disposition, pending, now);
    if (standaloneTopicChange) this.#state.currentTopic = signals.topic;
    if (signals.normalizedText) this.#state.lastIntent = resolution.resolvedIntent;
    this.#record('PARTICIPANT', originalText, now);
    return {
      languageAnalysis, intentClassification, ...resolution,
      relatedQuestionRef: resolution.relatedQuestionId ? pending.questionRef : null,
      evidence: [...resolution.evidence, ...evidence],
      session: this.state,
    };
  }

  endSession({ now }) {
    this.#checkTime(now);
    this.#clear(now);
    this.#ended = true;
    return this.state;
  }
}

export function createSession(options) {
  return new ContextSession(options);
}

export function registerPrompt(session, prompt, options) {
  return session.registerPrompt(prompt, options);
}

export function setActiveActivity(session, activity, options) {
  return session.setActiveActivity(activity, options);
}

export function processTurn(session, text, options) {
  return session.processTurn(text, options);
}

export function endSession(session, options) {
  return session.endSession(options);
}

export function selectLanguagePack(session, locale, options) {
  return session.selectLanguagePack(locale, options);
}

export function resetSession(session, options) {
  return session.resetSession(options);
}
