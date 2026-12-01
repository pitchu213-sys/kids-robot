# RUBY V1 reference specification

These are approved product targets. The language foundation is an initial implementation within that scope.

## Product and interaction

RUBY is an interactive educational companion for children. It understands Tunisian Arabic and speaks Modern Standard Arabic using only approved prerecorded audio at runtime. The core library targets 1,000 recordings and combines complete responses with modular voice blocks. Families can customize names using approved recordings.

RUBY adapts its personality and uses local contextual memory. It has four modes: free conversation, stories, learning and games. Touch, a wake word and limited listening sessions govern conversation. Proactive greetings observe cooldowns and quiet hours.

The stationary, customizable V1 body has no mechanical motors. An internal rechargeable battery charges via USB-C. Social and educational vision runs locally, with consent-based family recognition and digital eye tracking.

## Architecture and privacy

The Dual Brain Architecture consists of an ESP32-S3 Core and a mobile Brain. Language understanding combines rules, intent classification and an optional local language model. Understanding, decision, safety and voice composition are separate engines. The portable language engine is independent of the simulator, mobile UI and hardware.

The mobile application is local-first. Internet access supports content downloads, updates and purchase restoration. Routine conversation works offline. Parents have privacy-friendly reports and local data management.

## Content and progression

NFC cards permanently unlock knowledge and trigger activities when scanned. Branching stories can be standalone or interconnected. Learning includes general knowledge and optional curriculum-based content. Progression is shared across activities and avoids penalties and manipulative engagement.

## Mission 01-A language interface

The JavaScript ES module entry point is `simulator/engine/language/index.js`. It has no runtime dependencies and uses no platform APIs. Hosts can call:

- `normalizeTunisian(text)` for the original string and its normalized form.
- `analyzeAssertion(text)` for the assertion and its diagnostic fields.
- `analyzeText(text)` for both normalization and assertion fields in one result.

`assertion` is one of `AFFIRMATION`, `NEGATION`, `REFUSAL`, `UNCERTAINTY`, `UNKNOWN_ANSWER`, `POSTPONEMENT`, `MIXED` or `UNKNOWN`. `UNKNOWN_ANSWER` represents an explicit answer such as “I don't know.” `UNKNOWN` indicates that no reliable rule assigned a meaning. `subject` is `SELF`, `OTHER` or `UNKNOWN`. Self refers to the speaker. `temporalQualifier` is `NOT_NOW` when an explicit postponement is recognized, and otherwise `null`.

`negationDetected` tracks supported grammatical negation markers. A marker can appear in a quotation, a question or a clause with unresolved meaning. `ambiguity` marks scope problems, conflicts and mixed assertions. `matchedRules` contains diagnostic rule identifiers. Downstream consumers should require an unambiguous `SELF` result before treating a refusal as the speaker's own.

## Structured Hybrid Memory

Mission 01-C1 implements bounded, in-memory context for an individual participant in a host-owned session. It combines host-confirmed activity and prompt state with signals from the current turn. The language-independent resolver handles yes/no, choice and open questions, topic changes, refusals, postponements and stop signals. Accepting an activity proposal reports `ACCEPT_ACTIVITY`. The host confirms a real start through `setActiveActivity`. A stop signal clears the pending question immediately, and the host confirms when the activity has stopped.

Tunisian Arabic is the initial supported input dialect. The default adapter uses the existing language and intent engines and adds option alias and contextual stop handling. The approved output remains prerecorded Modern Standard Arabic. Future modular Language Packs can implement the same adapter contract. This mission implements the context layer and its test adapter.

### Context API

Import from `simulator/engine/context/index.js`. Supply integer timestamps in milliseconds from one nondecreasing host clock per session.

- `createSession({ sessionId, participantId, now, locale, mode, adapter, policy })` creates a session handle with a read-only `state` snapshot. Locale defaults to `ar-TN`, mode to `FREE_CONVERSATION`, and adapter to `tunisianAdapter`.
- `registerPrompt(session, prompt, { now, participantId })` registers a prompt after presentation. Pass `presented: true` with a host-assigned unique `questionId`, a `type` of `YES_NO`, `CHOICE` or `OPEN`, a `topic` and a `purpose`. Use `ACTIVITY_PROPOSAL` for a yes/no proposal with a known topic. Choice questions require at least two `options` with stable `optionId` values and nonempty `aliases` arrays. Optional fields include `activityId`, an earlier `expiresAt`, and presented `text` for recent memory. A new prompt replaces the pending prompt.
- `setActiveActivity(session, { activityId, topic }, { now, participantId })` records an activity the host confirms has begun. Pass `null` after the host confirms it has ended.
- `processTurn(session, text, { now, participantId, locale, adapter, questionId })` returns `languageAnalysis` and `intentClassification` separately from `resolutionStatus`, `resolvedIntent`, `resolvedTopic`, `resolvedAnswer`, `selectedOptionId`, `relatedQuestionId`, `evidence`, `ambiguityFlags` and the updated `session` snapshot. Status is `RESOLVED`, `UNRESOLVED` or `NOT_APPLICABLE`. The optional `questionId` binds a response to the presented prompt and prevents a delayed response tagged for an old question from answering its replacement. Use IDs unique across participants and session epochs.
- `endSession(session, { now })` clears temporary state and closes the handle. Discard any earlier snapshots retained by the host.

Temporary context expires after 300 seconds of inactivity, and a question expires after 120 seconds by default. The policy also defaults to six recent messages of 256 Unicode code points each, 16 entries in each activity disposition history, and 256 registered prompt IDs per uninterrupted epoch. The prompt ID limit prevents a previously consumed ID from being accepted again when the replay history fills. An epoch ends on session expiration, participant change, locale or adapter change, or session termination. Hosts may supply a participant ID when registering prompts or setting activities to reject events intended for another participant.

### Language adapter contract

An adapter supplies `normalizeText(text)`, `matchesOption(normalizedInput, alias)`, and `analyze(text)`. Analysis returns the adapter's original `languageAnalysis` and `intentClassification` alongside `signals`. The resolver consumes `signals.intent`, `topic`, `targetSubject`, `normalizedText`, `needsContext`, `needsClarification`, `negationDetected`, `ambiguity`, `isStop` and `answerKind`. Answer kinds are `AFFIRMATIVE`, `NEGATIVE`, `UNKNOWN`, `UNCERTAIN`, `POSTPONE` or `null`. An adapter should report `isStop: true` only for a direct stop command. The adapter controls which expressions count as answers and whether an input matches a presented alias. Use a new adapter instance or change the locale when switching languages so the session can invalidate temporary context.
