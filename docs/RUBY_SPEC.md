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

Tunisian Arabic is the initial production input dialect. The default pack uses the existing language and intent engines and adds option alias and contextual stop handling. Input pack selection is independent of the approved prerecorded Modern Standard Arabic output. A test-only synthetic pack exercises the same context layer with different vocabulary.

### Context API

Import from `simulator/engine/context/index.js`. Supply integer timestamps in milliseconds from one nondecreasing host clock per session.

- `createSession({ sessionId, participantId, now, locale, mode, adapter, policy, registry })` creates a session handle with a read-only `state` snapshot. Without an injected adapter or registry the initial pack is selected locally, with `ar-TN` as the default locale. Mode defaults to `FREE_CONVERSATION`. Supplying a registry binds locale and adapter selection to that registry for the life of the handle.
- `registerPrompt(session, prompt, { now, participantId })` registers a prompt after presentation. Pass `presented: true` with a host-assigned unique `questionId`, a `type` of `YES_NO`, `CHOICE` or `OPEN`, a `topic` and a `purpose`. Use `ACTIVITY_PROPOSAL` for a yes/no proposal with a known topic. Choice questions require at least two `options` with stable `optionId` values and nonempty `aliases` arrays. Optional fields include `activityId`, an earlier `expiresAt`, and presented `text` for recent memory. A new prompt replaces the pending prompt.
- `setActiveActivity(session, { activityId, topic }, { now, participantId })` records an activity the host confirms has begun. Pass `null` after the host confirms it has ended.
- `processTurn(session, text, { now, participantId, locale, adapter, questionRef, questionId })` returns `languageAnalysis` and `intentClassification` separately from `resolutionStatus`, `resolvedIntent`, `resolvedTopic`, `resolvedAnswer`, `selectedOptionId`, `relatedQuestionId`, `relatedQuestionRef`, `evidence`, `ambiguityFlags` and the updated `session` snapshot. Status is `RESOLVED`, `UNRESOLVED` or `NOT_APPLICABLE`. When an input can arrive asynchronously, capture `state.pendingQuestion.questionRef` when presenting the prompt and pass that same in-process object back with the reply. Its identity binds the reply to one presentation, session handle and epoch, even if a host reuses the display ID. For cross-process inputs, manage a host-side mapping back to the original reference. The bare `questionId` compatibility option is accepted only during the initial epoch. Untagged replies are treated as live input for the current question.
- `selectLanguagePack(session, locale, { now })` selects a supported pack from the attached registry or attaches a built-in registry if none was supplied. A pack change clears temporary context before the next turn. A registry-bound `processTurn` can also switch by passing a registered locale.
- `resetSession(session, { now })` clears temporary context and starts a new question epoch while keeping the participant, selected language and session handle.
- `endSession(session, { now })` clears temporary state and closes the handle. Discard any earlier snapshots retained by the host.

Temporary context expires after 300 seconds of inactivity, and a question expires after 120 seconds by default. The policy also defaults to six recent messages of 256 Unicode code points each, 16 entries in each activity disposition history, and 256 registered prompt IDs per uninterrupted epoch. The prompt ID limit bounds replay history. An epoch ends on session expiration, participant change, locale or adapter change, context reset, or session termination. A stale bound reply cannot accept a proposal or emit an activity request. Direct stop signals still take priority. Hosts may supply a participant ID when registering prompts or setting activities to reject events intended for another participant.

### Modular Language Pack Architecture

Trusted application code can import `createLanguagePackRegistry` from `simulator/engine/language-packs/index.js`. Each registry contains the Tunisian pack and can register other local packs with `register({ manifest, adapter })`. Inspect registered manifests with `list()` and select by locale with `select(locale)`. Locale tags are canonicalized, and unsupported locales, incompatible schemas, duplicate IDs or locales, and conflicting adapter identities raise errors. Pack registration accepts imported code supplied by the host. The registry has no download or external executable loading mechanism.

To add a language, place its adapter and manifest in a locale-specific module, import that module in trusted host code, register it, and pass the registry and locale to `createSession`. Test adapter behavior against the same context API. A manifest declares `id`, `locale`, `version` in `MAJOR.MINOR.PATCH` form, `schemaVersion`, `displayName`, `capabilities` and `implementationStatus`. Schema 1 accepts `PRODUCTION`, `EXPERIMENTAL` or `TEST_ONLY` packs with implemented `textUnderstanding`. The Tunisian manifest lists `asr`, `localAI` and `voice` as planned pack capabilities. Pack input selection has no effect on the approved MSA voice library.

An adapter supplies `normalizeText(text)`, `matchesOption(normalizedInput, alias)`, and `analyze(text)`. Analysis returns the original `languageAnalysis` and `intentClassification` alongside `signals`. Use the existing language-independent intent, topic, assertion and subject vocabularies. Include `intent`, `topic`, `subject`, `targetSubject`, `assertion`, `normalizedText`, `temporalQualifier` (a string or `null`), and the boolean signals `needsContext`, `needsClarification`, `negationDetected`, `ambiguity` and `isStop`. Answer kinds are `AFFIRMATIVE`, `NEGATIVE`, `UNKNOWN`, `UNCERTAIN`, `POSTPONE` or `null`. Report `isStop: true` only for a direct command. The adapter determines which expressions count as answers and how normalized input matches presented aliases.

Direct adapter injection without a registry remains available for Mission 01-C1 consumers. In that compatibility mode a host can supply its own locale label, and Tunisian private-use subtags can label the existing adapter. Registry selection always requires a registered locale and its own adapter.

## Decision Engine

Mission 01-D implements `decideInteraction(input)` in `simulator/engine/decision/index.js`. The portable engine reads the language and intent analyses, context result and trusted host inputs. Its rules use shared semantic enums across input packs. It returns a decision without changing session state, selecting voice assets or performing an activity. Safety assessment, approved content lookup, voice composition and activity execution are separate host responsibilities.

### Decision inputs

| Field | Contract |
| --- | --- |
| `languageAnalysis`, `intentClassification` | Original analysis objects from the context turn. Packs used for decisions supply the standard language and intent fields, including polarity, subject, ambiguity, temporal qualifier, classification source and diagnostic arrays. Additional pack diagnostics can remain on the originals. |
| `contextResolution`, `session` | The full `processTurn()` result and its exact `session` snapshot. Evaluate against trusted current state. |
| `languagePack`, `now` | The selected pack manifest and decision timestamp in milliseconds from the same host clock. |
| `preTurn` | `null` for a standalone turn, or `{ session, languagePack, questionRef, authorizationStatus }`. Capture the session snapshot and opaque reference when binding the input to the presented prompt. Pass that reference to `processTurn` and retain it here. The host supplies `FRESH`, `CONSUMED` or `UNKNOWN` from its authorization ledger. |
| `activeActivity` | Host-confirmed `{ activityId, topic }` or `null`. It must agree with the session. |
| `catalog`, `entitlements` | An array of approved entries `{ activityId, topic, mode, availability }` with unique IDs and `AVAILABLE` or `UNAVAILABLE` availability. The entitlement object maps IDs to `UNLOCKED`, `LOCKED` or `UNKNOWN`. Missing entitlements fail closed. The supported modes are `FREE_CONVERSATION`, `STORY`, `LEARNING` and `GAME`. |
| `parentalRestrictions` | `{ interactionAllowed, knowledgeAllowed, blockedActivityIds, blockedModes }` with boolean permissions and arrays. |
| `safetyAssessment` | Trusted per-turn `{ status, recommendTrustedAdult? }` with status `ALLOW`, `BLOCK` or `UNKNOWN` and an optional boolean indicator for trusted-adult guidance. |
| Optional proposal inputs | `activityCandidateId` disambiguates an explicit request when multiple activities share a topic. An empty host turn can nominate `automaticProposalActivityId` with trusted `automaticProposalHistory: { sessionId, participantId, declinedOrDeferredActivityIds }`. The host supplies session-wide disposition history so proposals stay suppressed after bounded context entries are evicted or reset. |

### Decision priority and outputs

A direct stop identified by the trusted context engine takes priority and emits `STOP_ACTIVITY` with `safetyStatus: NOT_REQUIRED`. The host stops whatever is active. Other decisions apply safety and parental restrictions, verify context and active activity, and then use explicit intent or a safe fallback. Missing, malformed or unknown safety data blocks activity and content decisions. The safety gate consumes assessments from the host. Synthetic assessment fixtures verify gate behavior only.

An explicit activity request can propose an eligible activity. The host registers the proposal only after presenting it. A start or switch requires an unambiguous affirmative answer, the original presented and unexpired `ACTIVITY_PROPOSAL`, the exact opaque reference and activity ID, matching session, participant, pack and activity state, plus fresh host authorization and current catalog, entitlement and parental approval. The same active activity yields `NO_ACTION`. Automatic proposals respect current activities, pending prompts and session-wide refusal and postponement history. A new explicit request may reopen a previously declined or deferred activity.

The result contains `action`, `responseKey`, `topic`, `activityId`, `relatedQuestionId`, `relatedQuestionRef`, `presentationHint`, `safetyStatus`, `reasonCodes` and `clarificationRequired`. Stable response keys such as `activity.propose`, `activity.start.request` and `safety.fallback` are identifiers for a future multilingual Voice Composer. Hints describe RUBY's expression. A recognized knowledge question requests lookup in approved content. Contextual answer processing carries question identity for the host and leaves educational grading to future work.

### Host execution and replay

Treat decision inputs as trusted in-process data. Maintain a session ledger keyed by the opaque question reference, or by a host token that maps to the exact reference. Supply fresh authorization only for the original bound turn. Before execution, recheck current activity and authorization conditions and atomically claim the reference so concurrent requests cannot execute twice. Dispatch with a stable idempotency key and retain the claim across retries. Once claimed, report `CONSUMED` on later decisions. The stateless engine produces the same result for identical snapshots. It neither claims references nor observes later changes. After the host confirms a start or stop, update context with `setActiveActivity()`.

## Modular Voice Composer

Mission 01-E implements `composeVoice(input)` in `simulator/engine/voice/index.js`. The composer is a deterministic, offline planner. It consumes trusted decision output and resolves it to reviewed local audio clip IDs. The default output remains prerecorded Modern Standard Arabic. Input Language Packs, voice selection, decision-making and audio playback have separate interfaces. Any input pack supplying the same semantic decision can use the same output pack.

### Voice packs and audio assets

`createVoiceRegistry({ defaultPack, allowTestPacks })` validates trusted local manifests. A host can register packs and select an explicit `voicePackId`. Without selection, the registry uses its configured default. The shipped default `ruby.msa` uses output locale `ar`, voice identity `ruby-msa-v1`, and implementation status `RECORDING_PLAN`. Voice pack schema 1 declares `id`, `outputLocale`, `voiceIdentity`, `version`, `schemaVersion`, `implementationStatus`, `assets`, and `variants`. Test-only voices require a registry that explicitly enables them. Future reviewed releases can be supplied as the host's default pack.

Each audio asset declares `clipId`, exact transcript `text`, `localAudioPath`, `role`, `responseKeys`, `permittedContexts`, `forbiddenContexts`, `presentationHint`, `approvalStatus`, and optional `durationMs` when verified. Roles are `COMPLETE_RESPONSE`, `REACTION`, `RESPONSE`, `FOLLOW_UP`, `SAFETY`, and `CLARIFICATION`. Approval states are `NEEDS_RECORDING`, `NEEDS_REVIEW`, and `APPROVED`. Selectors match all of their fields and may constrain action, topic, activity ID, safety status, presentation hint, or a reason code. At least one permitted selector must match. A matching forbidden selector vetoes use.

A variant binds a stable `variantId`, action, response key, semantic purpose and `COMPLETE` or `MODULAR` kind to an ordered `clipIds` list and an approval state. Complete responses use a single reviewed recording. Modular responses use only an explicitly reviewed sequence with a response clip, an optional preceding reaction, and an optional following clip. Both the whole sequence and every constituent clip must be approved. The default clip budget is three. Host-configurable history defaults to six recent variant IDs for the selected pack. When suitable alternatives exist, selection avoids the immediately preceding variant, favors complete responses within the remaining pool, and uses recency and manifest order to break ties. Stop and safety skip repetition handling.

### Composition and playback contract

`composeVoice({ decision, registry, voicePackId, availableAudioPaths, recentVariantIds, policy })` returns `status` (`SPEAK`, `SILENT` or `UNAVAILABLE`), `responseKey`, `voicePackId`, `variantId`, `approvedClipIds`, `playbackSequence`, `presentationHints`, `pendingQuestion`, and `reasonCodes`. `policy` can override `maxClips` and `recentHistoryLimit`. The host supplies verified availability as an array of local `audio/…` paths relative to the simulator audio root's parent. The composer performs no filesystem or playback operations. A usable path must be approved, present in the host's availability list, and syntactically local. The host verifies that the resolved file stays in its audio root and corresponds to the reviewed recording.

The composer validates all 16 action and response-key pairings. `NO_ACTION` is silent. The host handles `STOP_ACTIVITY` immediately, before composition or playback, and may play an optional acknowledgement afterward. Blocked or unknown safety permits only a separately approved safety recording for the exact status, or silence. Safety acknowledgements have no follow-up. Start and switch requests permit request acknowledgements. A knowledge lookup permits an acknowledgement of the lookup, and a contextual answer permits an ungraded acknowledgement. These actions carry no execution confirmation, factual answer, or grading decision.

A reviewed clip containing a question carries exact `pendingQuestion` metadata through its `question` annotation. Activity offers identify the exact activity ID, topic and yes/no purpose. Choice questions carry stable reviewed option IDs and aliases. A question must be the final clip in its sequence. The host may map stable option IDs to aliases for the active input language while preserving the spoken choices. Only after the entire plan actually completes may the host assign a question ID and call `registerPrompt()` with `presented: true`. Discard the metadata if playback is missing, fails or is interrupted.

### Recording inventory and plan

The [legacy audio inventory](RUBY_AUDIO_INVENTORY.md) distinguishes verified file presence, duplicate paths, missing bindings and review status. The [MSA recording catalog](ruby_msa_recording_catalog.json) lists 18 proposed transcripts for the 15 speakable response keys. These are recording requests marked `NEEDS_RECORDING`. The shipped pack has zero approved recordings. Synthetic fixtures demonstrate planner behavior. Future audio coverage depends on a trusted review of each file's words, voice, context, presentation and question binding. Runtime voice activity and content selection use the approved manifest rather than legacy recording flags.

## Offline Integration Laboratory

Mission 01-G1 connects the registered Tunisian Language Pack, Context Memory, Decision Engine and shipped MSA Voice Composer through a portable host under `simulator/engine/integration/`. The separate `simulator/ruby-lab.html` page shows actual engine outputs and in-memory simulated activity state for adult developers. Its safety assessment defaults to `UNKNOWN`. The selectable synthetic safety statuses test gate behavior.

The production voice plan and the **TEST PREVIEW** channel are separate. Text drafts come from the proposed catalog and require explicit confirmation before a simulated question is registered. The host uses the exact captured question reference, checks authorization and current content and parental permissions, and atomically claims an eligible start or switch before confirming a simulated activity. The independent Stop control immediately clears the activity and pending presentation. Knowledge lookup only reports the absence of approved knowledge content in the lab.

From the repository root, run `python -m http.server 4173 --bind 127.0.0.1` and open `http://127.0.0.1:4173/simulator/ruby-lab.html`. The [lab guide](RUBY_LAB.md) documents test scenarios, the fixed conversation evaluation and recording approval requirements. The laboratory implements local synthetic testing. Production playback, a real safety classifier, approved knowledge lookup and complete activities remain future work.
