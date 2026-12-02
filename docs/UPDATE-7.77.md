# 7.77 community: durable intentions and navigation timing

December 1, 2026. Android **7.77-community / 230**. Pico remains
**7.20-supervision-hold**, with no firmware or calibration changes. Based on
`bf148b63a2a0bd57409123b7121b8ddf7a008085`.

This implements the first three practical recommendations from the second
opinion: local diagnostics, attributed intention/event continuity, and measured
camera scheduling. It is a source release; publishing does not update Andrew's
phone or flash the Pico. Private voice/runtime integrations remain excluded.

## Changes

- `flight-recorder.js` keeps at most 600 diagnostic records, retained for three
  days, in local storage. Its field allowlist accepts timing, cycle/step, phase,
  controller hold/reset-code/uptime, RSSI and memory metadata. It rejects prompts,
  credentials, images, transcripts, destinations, URLs and arbitrary strings.
  Writes are debounced. An uptime regression is recorded as an observation, not
  a diagnosis of brownout versus Wi-Fi loss. Timing uses a session-relative
  monotonic clock; retention uses an hour-rounded wall clock.
- `intentions.js` replaces the single pending-event slot with an attributed
  queue. Scheduled self actions, owner tasks, perception and walking outcomes
  cannot overwrite one another. Human turns retain priority. Self events wait
  while autonomy is off. Provider deferrals before tool execution retry the
  same event after a cooldown. After a tool starts, interruption retains
  context instead of replaying the whole event. On restart, in-flight events
  become interrupted; untouched pending events remain queued. Backgrounding
  preserves queued work, while explicit Stop/Sleep cancels it. Late walking
  callbacks and retry handlers cannot revive a cancelled generation.
- Events must persist their in-flight marker before the executive handles them.
  If storage cannot be written, queued execution waits and history reports the
  error. Stop remains immediate; if its cancellation save fails, the app tries
  to remove the stale persisted queue. Storage failure cannot make a persistence
  guarantee, and the error is visible. History remains in RAM where possible.
- `record_intention` and `inspect_intentions` give Andrew a bounded record of
  commitments, progress, deferrals and reasons for declining ordinary requests.
  Paged inspection retrieves older records and retained evidence without sending
  the full ledger on every turn.
  Existing task records are mirrored with owner/self attribution. They remain
  the task scheduler; the ledger does not add another action loop or grant motor
  authority. Deferred review times are context, not executable timers.
  Completion is explicitly *reported*, with cited tool evidence; neither an
  ACK nor a task report proves arrival. Context includes only bounded excerpts
  and warns that recorded observations are historical, not current clearance.
- Cloud walking checks reserve their existing provider budget before taking
  the image. This now applies to the configured provider as well as fast OpenAI
  navigation. Local checks retain their route. The preview worker measures
  capture-to-ACK age and sets its next same-boundary delay to
  `min(750, max(0, 2500 - 2 * age - 125))` ms. For example, a 1,900 ms result
  starts another check immediately instead of adding a fixed 750 ms wait; a
  200 ms result keeps the usual cadence. Only one inference is pending. New
  cycle boundaries still trigger immediately, frame validity stays 2,500 ms,
  and provider budgets/shared 429 cooldown remain authoritative. This cannot
  make a consistently over-budget model fast enough for continuous walking.

In **Controls → Advanced → Runtime history**, the owner can inspect intentions,
preview/copy diagnostic JSON and clear diagnostics separately. The preview is
excluded from saved preferences. Intentions contain personal text and selected
excerpts go to the chosen mind provider; diagnostics have no automatic upload.
The queue allows 64 live events plus 32 terminal events. The intention ledger
allows 64 open entries plus 64 terminal entries, 12 transitions per entry, and
96 tool-evidence records. Full queues reject new work visibly rather than
silently deleting existing work.

## Validation and limits

- 98 JavaScript suites, including queue concurrency, real executive delivery,
  attribution, human priority, cooldown, Stop races, restart, storage failure,
  evidence/report distinctions, recorder privacy/bounds and adaptive cadence.
- 434 Python firmware tests; bridge smoke test without opening a serial port.
- 9 Java tests, debug APK build and Android lint.
- Isolated API 34 emulator: app startup, runtime-history rendering, diagnostic
  preview allowlist, separate clear behavior, pending/interrupted event recovery
  after WebView reload, and no active motion.

These are software and emulator checks. They do not demonstrate faster physical
travel, reliable Wi-Fi, adequate power delivery, actual object arrival or live
provider/voice quality. No robot movement, phone installation or Pico flashing
was performed. IMU-derived odometry, automatic steering learning and preference
rewards remain deferred until measured trials justify them.
