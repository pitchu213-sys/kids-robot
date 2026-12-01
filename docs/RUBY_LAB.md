# RUBY Brain Lab

The lab is a local, text-only tool for adult developers using synthetic input. Start the server from the repository root with Python 3.

```sh
python -m http.server 4173 --bind 127.0.0.1
```

Open [the local Brain Lab](http://127.0.0.1:4173/simulator/ruby-lab.html) in a modern browser with ES module and JSON import attribute support. The local server only serves files. The lab needs no internet connection, installation, credentials or external services.

## Testing a turn

1. With safety set to `UNKNOWN`, send a synthetic greeting or request and inspect the fallback. Check **I’m an adult tester** to enable the synthetic `ALLOW` and `BLOCK` controls. This checkbox self-identifies the tester and has no production authentication or safety role.
2. Select `ALLOW` and enter `نحب نلعب`. The decision is `PROPOSE_ACTIVITY`. The Brain Monitor reports the actual voice plan as `UNAVAILABLE`. The separate **TEST PREVIEW** box displays text from the proposed MSA catalog.
3. Click **Confirm preview** to register the matching simulated question. Enter `إي` to accept, `لا` to refuse, or `توة لا` to postpone. Entering `إي` before confirmation cannot authorize a start.
4. Enter `نحب نسمع حكاية` or `علمني الحساب` to exercise story and counting. Once an activity is active, a new proposal preserves it until a valid acceptance produces a switch request. Lock an activity or clear **Permit activity** to exercise the controls.
5. Click **Stop activity** to stop directly, or send `براكة يا روبي` to exercise language-recognized stop. Stopping clears temporary context and invalidates pending preview and activity authorization. Reset and participant selection discard the transcript, start a new in-memory session, and restore the development fixtures.

Try `علاش السماء زرقاء؟` under `ALLOW`. The actual decision requests a knowledge lookup. The lab reports that approved knowledge content is unavailable.

## Automated evaluation

Run the native automated tests and the fixed conversation evaluation from the repository root.

```sh
node --test --test-isolation=none --test-reporter=tap
node simulator/engine/integration/evaluate.mjs
```

The evaluation prints the expected and observed trace for every synthetic scenario and labels correct resolution, safe abstention, missed intent and incorrect action. It uses a controlled clock for expiry. The suite covers proposal confirmation, refusal, postponement, third-person statements, ambiguity, switching, stop, missing audio, content restrictions, and stale authorization. This is coverage of the fixed conversations only.

## Architecture and limits

The host binds a registered Tunisian input pack, captures trusted pre-turn state and the opaque question reference, and sends the turn through Context Memory and the Decision Engine. It calls the shipped Voice Composer with an empty availability list. The separate preview channel selects test text from the unrecorded catalog. Its presentation receipt authorizes only the isolated simulation. A production host would register an audio prompt after confirmed playback of approved recordings.

The host checks the current safety fixture, entitlement and permission immediately before a simulated start or switch. An in-memory authorization ledger claims the exact question reference synchronously before changing activity state. Duplicate execution returns the same receipt while the turn is current. Stop, competing turns, expiry, session reset and participant changes invalidate outdated work. Delayed inputs must carry their original captured reference.

The three activities are state simulations. The lab has no microphone, camera, speech playback, approved knowledge data, grading, permanent logs or real safety classifier. Production audio coverage remains zero. Review each recording, transcript, semantic binding and question metadata through the trusted approval process before enabling real playback.
