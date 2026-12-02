# OwlBot 7.75 community update

Published source snapshot: December 1, 2026. Android version **7.75-community**
(`versionCode 228`), Pico firmware **7.19-inline-steering2**. The Android package
remains `dev.owlbot.brain`; this is the community build, not the private device APK.

## Providers and conversation

Ollama Cloud, LAN Ollama and compatible endpoints remain available. OpenAI can
now use either a separately stored API key or **Sign in with ChatGPT**. Select the
provider in Mind settings, finish browser sign-in, return to OwlBot, and choose
from the account's discovered models. Model availability and ChatGPT plan usage
depend on the account and service; API billing is separate. Account switching
cancels outstanding requests and clears the old catalog. A failed sign-in keeps
its diagnostic visible and the issued account registration available for retry.

The native OpenAI adapter uses PKCE, callback state, signed ID-token checks,
Android Keystore-backed encrypted storage, bounded requests and cancellation.
It waits for the app to return to the foreground before exchanging browser login
credentials. Tokens do not pass through the WebView. Provider API keys use
separate storage slots; changing provider does not forward another provider's key.

## Walking, steering and connection recovery

- Fixed-phone bodies can walk without pan/tilt servos. Select the actual mounted
  forward camera. Optional sonar is not required and absent range data is not
  invented.
- Pico owns the gait and supports steering within walking strokes, returning the
  turn joint to its taught Closed endpoint. Walking steering is capped at 32% of
  calibrated turn travel. Adaptive trim and fixed 24%, 28%, 30% or 32% right
  correction are selectable; these are linkage fractions, not heading degrees.
  Choose a correction for your body and floor. No private calibration is shipped.
- Fast OpenAI navigation uses a compact floor/heading report and its own bounded
  request budget, independently of the conversation model. It currently requests
  `gpt-6.1-terra` with reasoning `none`; use the main vision route if that model is
  unavailable to your account. Malformed, stale or uncertain observations cannot
  authorize another cycle. Frames can be checked while a gait is running.
- An involuntary connection loss retains the walking destination and keeps trying
  to reconnect. Waiting does not consume the active travel deadline. Recovery
  halts leftover motion, checks the saved controller/gait configuration, and takes
  a fresh camera view before resuming. It does not replay the interrupted command.
- Stop, Sleep, owner motor-off, manual Disconnect and entering Settings cancel
  travel. A changed controller configuration prevents automatic resumption.
- A blocked route can trigger a checked small detour while retaining the target.
  Seeing a destination or receiving a controller acknowledgement is not arrival.
- Reset evidence distinguishes recorded brownouts from ordinary radio/link loss;
  radio recovery remains separate from hardware power diagnosis.

## Personal agency and spontaneous conversation

The **Personal agency** button in Identity settings is off until enabled. When
enabled, ordinary movement requests enter the existing reasoning loop, where the
companion can accept, negotiate, defer or decline for a concrete reason. Accepted
requests should be followed through. Stop and physical authority controls remain
immediate. This is a behavioral policy, not a claim of consciousness.

Autonomous discoveries can be spoken as statements, without requiring a recent
face match or a question-shaped sentence. Existing autonomy, speech and Starts
conversations settings still apply; human conversation keeps priority. A feet-still
hold defers physical goals while allowing feasible phone-only goals. This update
does not import Andrew's personal identity, memories or owner-specific instructions.

## Validation and limits

Local publication checks passed: 92 JavaScript suites, 417 Python tests, nine
native Java tests, the laptop bridge dry-run smoke test, Android debug assembly
and lint. The regression suite covers compact navigation parsing, camera freshness, live
steering, indefinite reconnection, changed calibration, late callbacks, immediate
Stop, provider-key separation, OAuth protocol validation, foreground login gating,
personal-goal selection and agency routing. CI builds and lints the Android APK,
runs JavaScript/Java tests and tests Pico logic with mocked hardware.

Development-device observations included sustained corrected walking and a
controlled link interruption followed by renewed camera checks. Both brownouts
and radio association failures have occurred in hardware trials; software recovery
does not repair an inadequate power supply. Passing beside an obstacle did not
establish a fully validated autonomous detour. Independent agency behavior still
needs live evaluation. Automated tests do not measure physical travel or prove
general collision avoidance. The community APK has not been installed over the
private device app as part of this publication.

## Publication boundaries

Private local-model runtimes/downloaders, face-embedding weights, offline speech
weights and the unofficial neural-voice transport remain excluded. Community
speech uses Android device TTS, so the private voice's latency improvements are
not claimed for this build. Credentials, account registrations, photos, logs,
network identifiers, servo calibration and live-agent state are not published.
