import { createSession, DEFAULT_POLICY, endSession, processTurn, registerPrompt, resetSession, setActiveActivity } from '../context/index.js';
import { decideInteraction } from '../decision/index.js';
import { createLanguagePackRegistry } from '../language-packs/index.js';
import { composeVoice, msaVoicePack } from '../voice/index.js';
import { LAB_ACTIVITIES } from './lab_catalog.js';
import { makeTestPreview } from './test_preview.js';

const executionActions = new Set(['REQUEST_ACTIVITY_START', 'REQUEST_ACTIVITY_SWITCH']);

function receipt(status, reasonCode, activityId = null) {
  return Object.freeze({ status, reasonCode, activityId });
}

class LabHost {
  #clock;
  #now = 0;
  #registry = createLanguagePackRegistry();
  #languagePack = this.#registry.select().manifest;
  #session;
  #sessionNumber = 0;
  #questionNumber = 0;
  #revision = 0;
  #generation = 0;
  #captures = new WeakMap();
  #claims = new WeakMap();
  #executable = new WeakMap();
  #preview = null;
  #previewTime = null;
  #safety = Object.freeze({ status: 'UNKNOWN' });
  #entitlements;
  #blockedActivityIds;

  constructor({ clock = Date.now, participantId = 'tester-a' } = {}) {
    if (typeof clock !== 'function') throw new TypeError('A host clock function is required');
    this.#clock = clock;
    this.#createSession(participantId, this.#readTime());
  }

  #readTime() {
    const now = this.#clock();
    if (!Number.isSafeInteger(now) || now < this.#now) throw new RangeError('Lab clock must use nondecreasing milliseconds');
    this.#now = now;
    return now;
  }

  #createSession(participantId, now) {
    if (typeof participantId !== 'string' || !participantId.trim()) throw new TypeError('Participant ID is required');
    if (this.#session) endSession(this.#session, { now });
    this.#session = createSession({ sessionId: `lab-${++this.#sessionNumber}`, participantId, now, registry: this.#registry });
    this.#revision++;
    this.#generation++;
    this.#claims = new WeakMap();
    this.#preview = null;
    this.#previewTime = null;
    this.#safety = Object.freeze({ status: 'UNKNOWN' });
    this.#entitlements = Object.fromEntries(LAB_ACTIVITIES.map(({ activityId }) => [activityId, 'UNLOCKED']));
    this.#blockedActivityIds = new Set();
  }

  get state() {
    return Object.freeze({
      session: this.#session.state, preview: this.#preview, safetyStatus: this.#safety.status,
      languagePack: this.#languagePack,
      voicePack: Object.freeze({ id: msaVoicePack.id, outputLocale: msaVoicePack.outputLocale,
        voiceIdentity: msaVoicePack.voiceIdentity, approvedRecordingCount: 0 }),
      activities: Object.freeze(LAB_ACTIVITIES.map((entry) => Object.freeze({
        ...entry, entitlement: this.#entitlements[entry.activityId], permitted: !this.#blockedActivityIds.has(entry.activityId),
      }))),
    });
  }

  setSafety(status, { adultTester = false } = {}) {
    if (!['ALLOW', 'BLOCK', 'UNKNOWN'].includes(status)) throw new TypeError('Invalid synthetic safety status');
    if (status !== 'UNKNOWN' && adultTester !== true) throw new Error('Adult tester confirmation is required');
    this.#safety = Object.freeze({ status });
    return this.state;
  }

  setEntitlement(activityId, status) {
    if (!Object.hasOwn(this.#entitlements, activityId) || !['UNLOCKED', 'LOCKED', 'UNKNOWN'].includes(status)) {
      throw new TypeError('Invalid activity entitlement');
    }
    this.#entitlements[activityId] = status;
    return this.state;
  }

  setActivityPermission(activityId, permitted) {
    if (!Object.hasOwn(this.#entitlements, activityId) || typeof permitted !== 'boolean') throw new TypeError('Invalid activity permission');
    if (permitted) this.#blockedActivityIds.delete(activityId);
    else this.#blockedActivityIds.add(activityId);
    return this.state;
  }

  #activityPermitted(activityId) {
    return LAB_ACTIVITIES.some((entry) => entry.activityId === activityId && entry.availability === 'AVAILABLE')
      && this.#entitlements[activityId] === 'UNLOCKED' && !this.#blockedActivityIds.has(activityId);
  }

  reset() {
    this.#createSession(this.#session.state.participantId, this.#readTime());
    return this.state;
  }

  switchParticipant(participantId) {
    if (participantId !== this.#session.state.participantId) this.#createSession(participantId, this.#readTime());
    return this.state;
  }

  #halt(now) {
    this.#preview = null;
    this.#previewTime = null;
    this.#claims = new WeakMap();
    resetSession(this.#session, { now });
    this.#revision++;
    this.#generation++;
    return receipt('STOPPED', 'IMMEDIATE_HOST_STOP');
  }

  stop() {
    return this.#halt(this.#readTime());
  }

  captureTurn() {
    const token = Object.freeze({});
    const session = this.#session.state;
    this.#captures.set(token, {
      handle: this.#session, generation: this.#generation, session, questionRef: session.pendingQuestion?.questionRef ?? null,
    });
    return token;
  }

  #decisionInput(context, captured, now) {
    const questionRef = captured.questionRef;
    return {
      languageAnalysis: context.languageAnalysis, intentClassification: context.intentClassification,
      contextResolution: context, session: context.session, languagePack: this.#languagePack,
      preTurn: {
        session: captured.session, languagePack: this.#languagePack,
        questionRef, authorizationStatus: questionRef ? this.#claims.get(questionRef) ?? 'UNKNOWN' : 'UNKNOWN',
      },
      activeActivity: context.session.activeActivity, now, catalog: LAB_ACTIVITIES, entitlements: this.#entitlements,
      parentalRestrictions: { interactionAllowed: true, knowledgeAllowed: true, blockedActivityIds: [...this.#blockedActivityIds], blockedModes: [] },
      safetyAssessment: this.#safety,
    };
  }

  submit(text, { capture = this.captureTurn(), autoExecute = true } = {}) {
    if (typeof text !== 'string' || typeof autoExecute !== 'boolean') throw new TypeError('A text turn requires a string and boolean execution option');
    const captured = this.#captures.get(capture);
    if (!captured) return Object.freeze({ status: 'REJECTED', diagnostics: Object.freeze(['UNKNOWN_OR_USED_TURN_CAPTURE']) });
    this.#captures.delete(capture);
    if (captured.handle !== this.#session || captured.generation !== this.#generation) {
      return Object.freeze({ status: 'REJECTED', diagnostics: Object.freeze(['STALE_SESSION_CAPTURE']) });
    }

    const now = this.#readTime();
    const stale = captured.questionRef !== (this.#session.state.pendingQuestion?.questionRef ?? null);
    if (stale && !captured.questionRef) {
      return Object.freeze({ status: 'REJECTED', diagnostics: Object.freeze(['CAPTURE_PREDATES_CURRENT_PROMPT']) });
    }
    const context = processTurn(this.#session, text, { now, questionRef: captured.questionRef ?? undefined });
    const decision = decideInteraction(this.#decisionInput(context, captured, now));
    if (!stale) {
      this.#preview = null;
      this.#previewTime = null;
      this.#revision++;
    }
    const stopped = decision.action === 'STOP_ACTIVITY' ? this.#halt(now) : null;
    const voice = composeVoice({ decision, availableAudioPaths: [] });
    const preview = !stale && !stopped ? makeTestPreview(decision) : null;
    if (preview) {
      this.#preview = preview;
      this.#previewTime = now;
    }

    const diagnostics = [];
    if (decision.action === 'KNOWLEDGE_LOOKUP') diagnostics.push('APPROVED_KNOWLEDGE_CONTENT_UNAVAILABLE');
    if (voice.status === 'UNAVAILABLE') diagnostics.push('NO_APPROVED_AUDIO_AVAILABLE');
    if (preview) diagnostics.push('TEXT_PREVIEW_ONLY');
    const result = {
      status: 'TURN', context, decision: Object.freeze(decision), voice, preview, execution: stopped,
      diagnostics: Object.freeze(diagnostics),
    };
    if (executionActions.has(decision.action)) {
      this.#executable.set(result, { captured, revision: this.#revision, decision });
      if (autoExecute) result.execution = this.execute(result);
    }
    return Object.freeze(result);
  }

  confirmPreview(preview) {
    if (preview !== this.#preview || !preview?.pendingQuestion) return receipt('REJECTED', 'NO_CURRENT_QUESTION_PREVIEW');
    const now = this.#readTime();
    if (now - this.#previewTime >= DEFAULT_POLICY.questionTimeoutMs
        || now - this.#session.state.updatedAt >= DEFAULT_POLICY.inactivityTimeoutMs) {
      this.#preview = null;
      this.#previewTime = null;
      return receipt('REJECTED', 'PREVIEW_EXPIRED');
    }
    if (this.#safety.status !== 'ALLOW') return receipt('REJECTED', 'SIMULATED_PRESENTATION_SAFETY_NOT_ALLOWED');
    const question = preview.pendingQuestion;
    if (question.activityId && !this.#activityPermitted(question.activityId)) return receipt('REJECTED', 'ACTIVITY_ACCESS_CHANGED');
    const state = registerPrompt(this.#session, {
      ...question, questionId: `lab-question-${++this.#questionNumber}`, presented: true, text: preview.text,
    }, { now });
    this.#claims.set(state.pendingQuestion.questionRef, 'FRESH');
    this.#preview = null;
    this.#previewTime = null;
    this.#revision++;
    return receipt('CONFIRMED', 'TEST_PREVIEW_PRESENTED', question.activityId);
  }

  execute(turn) {
    const entry = this.#executable.get(turn);
    if (!entry || entry.captured.handle !== this.#session || entry.revision !== this.#revision) {
      return receipt('REJECTED', 'STALE_OR_UNKNOWN_AUTHORIZATION');
    }
    if (entry.receipt) return entry.receipt;
    const now = this.#readTime();
    const { captured, decision } = entry;
    const question = captured.session.pendingQuestion;
    if (!question || now >= question.expiresAt || now - this.#session.state.updatedAt >= DEFAULT_POLICY.inactivityTimeoutMs
        || captured.questionRef !== decision.relatedQuestionRef || this.#claims.get(captured.questionRef) !== 'FRESH') {
      return receipt('REJECTED', 'AUTHORIZATION_EXPIRED_OR_CONSUMED');
    }
    if (this.#safety.status !== 'ALLOW') return receipt('REJECTED', 'CURRENT_SAFETY_NOT_ALLOWED');
    if (!this.#activityPermitted(decision.activityId)) return receipt('REJECTED', 'ACTIVITY_ACCESS_CHANGED');
    // Claim and execution are synchronous in this host. No code can interleave between the two.
    this.#claims.set(captured.questionRef, 'CONSUMED');
    setActiveActivity(this.#session, { activityId: decision.activityId, topic: decision.topic }, { now });
    entry.receipt = receipt('EXECUTED', 'SIMULATED_ACTIVITY_CONFIRMED', decision.activityId);
    return entry.receipt;
  }
}

export function createLabHost(options) {
  return new LabHost(options);
}
