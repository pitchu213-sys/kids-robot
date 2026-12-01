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
