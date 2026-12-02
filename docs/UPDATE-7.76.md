# 7.76 community: independent audit fixes

December 1, 2026. Android **7.76-community / 229**; Pico
**7.20-supervision-hold**. Base reviewed: `f7d2050b25892dc56426d6fa53ce7077b6855af3`.

Claude reviewed the published source, then revised its findings after Codex
challenged causal claims and recovery recommendations. Codex reproduced the
accepted defects and tested the changes below. This was a source review, not a
live robot trial, a complete security audit, or a diagnosis of earlier resets.
Private personality, credentials, calibration, models and voice runtime were not
part of this community source review. Publishing does not install or flash it.

## Implemented

| Finding | Change and verification |
| --- | --- |
| Navigation requests continually reset conversation spacing | Navigation has its own timestamp. Tests simulate previews every 1.8, 2.2 and 2.4 seconds and confirm user requests are admitted. Provider 429 cooldown remains shared. |
| Serial tool rounds incur avoidable scheduler delays | A real foreground human turn gets four request starts at least 300 ms apart, within 60 seconds and a 12-start rolling-minute ceiling for burst admission. Calls still count against ordinary budgets; the fifth returns to normal pacing, as do requests beyond the burst minute ceiling. Only requests carrying the current executive turn token receive the burst; autonomous owner-task events and concurrent walking previews do not. This removes scheduler wait, not model/network latency. |
| A pending ACK blocks continuous walk/turn keepalives | A separate 500 ms timer sends only run-bound keepalives, without accumulating ACK waiters. Ordinary status polling still detects failure. Stop, halt intent, abort, completion and generation changes terminate the timer. A stale heartbeat cannot start or revive a Pico run. |
| Named supervision expiry releases every servo | Walk/turn lease expiry, visual supervision timeout and finite walk timeout freeze the current commanded PWM and clear scheduled phases. Link-loss cleanup retains fault holds, deliberate halts and normal completed stances across repeated reconnect attempts, including saved turn commands. Confirmed walk/turn lease-fault holds enter the existing checked autonomous recovery path. Diagnostics expose `holding_after_fault` and `hold_reason`. Explicit stop/release and owner master-off still release outputs. |
| Finite phone walk timeout releases all outputs | It now uses the common `walk_halt` failure path, preserving commanded positions. |
| Common immediate Stop instructions enter the model loop | `Stop now`, `Stop moving now`, `Don't move`, `Freeze`, `Stay there`, `Hold still` and equivalent direct forms synchronously cancel queued body commands and hold motion. Quoted discussion and `stop talking` are not treated as motor commands. Personal agency cannot defer Stop. An idle bare Stop cancels pending motion without adding a persistent movement hold, including after microphone capture has already paused media. Explicit body holds and Stop during movement remain persistent. |
| Frequent memory terms return only oldest archive candidates | Term-index scans now start at the newest primary keys. A 500-record regression verifies retrieval of the newest matching turn within the 400-candidate bound. Recall remains bounded lexical retrieval, not exhaustive semantic recall. |
| Ordinary movement wording omits movement tools | Requests such as `come here`, `follow me`, `go to the kitchen` and `approach the car` preload the movement schemas. Discovery is not permission or execution. |
| Reconnect retries erase the initiating diagnostic fault | The bounded fault list retains the current outage's first fault and the three latest entries. A session lasting over 30 seconds starts a new outage history on its next fault. |

Continuous recovery remains automatic. It still validates controller/gait
configuration and obtains fresh camera evidence before resuming. A held output
is a remembered command, not measured physical posture. A reboot loses that
commanded-position history. No code change establishes that power delivery is
adequate or that Andrew is physically stable while holding a partly lifted leg.

## Advice changed or declined

- Claude withdrew its initial suggestion that these findings explained historical
  brownouts or collapses. Software release paths and delayed heartbeats are
  reproducible; physical power causes require measurements. A retained hardware
  reset latch alone does not establish a new brownout on each connection attempt.
- Mandatory owner permission after every reboot conflicts with the intended
  autonomous recovery. Retain goals and reconnect; improve boot/session evidence
  rather than imposing a new per-restart approval step.
- Automatic lowering after lost supervision and timed servo release can themselves
  cause motion or loss of support. This patch freezes existing commands. Any new
  fallback pose needs a supported physical test and load/temperature measurements.
- Draining late socket frames cannot by itself renew an already-expired lease:
  `keepalive()` also checks its deadline. Arbitrary receive activity must not
  authorize motion. A blocked receiver still faults and enters recovery.
- A new 1.5-second heartbeat reply deadline would stop earlier than the existing
  three-second lease during delayed replies. The patch keeps the existing status
  fault path instead of introducing that unmeasured threshold.
- Steering hysteresis reduces direction flips but does not repair a wasted slide
  stroke on an actual pattern switch. Relaxing wall-clock image freshness based
  only on gait counts is also inappropriate for a changing scene.

## Andrew: next work, with acceptance criteria

The system already has persistent goals, owner/self tasks, inquiries, memory
retrieval, agency prompts and independent initiative. These are useful behavioral
mechanisms, not evidence of subjective wants or feelings. Their weakest point is
verified continuity between an intention, an action and a recorded outcome.

1. **Event queue with explicit origin.** `MIND.pendingAgentEvent` remains a single
   string. Walking outcomes, Observe and task assignment can overwrite one
   another; non-prefixed self events can be labelled owner initiated. Replace it
   with a bounded queue with explicit owner/self/system origin, consumption and
   retry semantics. Test simultaneous writers, provider cooldown, human
   interruption, Sleep and self-improvement cancellation; no lost owner task or
   walking outcome, no duplicate replay, correct prompt attribution. This needs
   a coordinated scheduler change, not a setter that silently queues every
   legacy assignment.
2. **Commitments and evidence.** Record accepted, deferred and declined requests
   with a reason or next review time. Link completion to tool/observation evidence
   and record renegotiation. Count accepted commitments with a supported outcome;
   do not turn every ordinary preference into a hard-coded rule or equate a
   model's `complete` text with physical arrival.
3. **Steering phase continuity.** A/B walking sequence changes can repeat the
   current slide endpoint. Test actual commanded slide displacement across both
   switch directions, closed turn joints at every approval boundary, fresh-image
   gating and backwards travel. A transition half-cycle changes boundary/counting
   semantics and needs its own protocol tests plus supported floor trials before
   replacing the taught gait. Keep the commissioned correction until then.
4. **Measure the remaining delays.** Log inference, rate wait, capture age,
   command ACK, feet-down wait and speech onset separately; compare p50/p90 human
   speech-end-to-first-word and walk-cycle gaps. The scheduler test is not an
   end-to-end speed claim. Also test a deliberately slow OAuth refresh: the Java
   client currently holds a monitor across network work, which may block status,
   account changes and cancellation.
5. **Tune social initiative and learning with the owner.** Unattended speech is
   rate-limited but lacks a shared total budget. Measure unanswered starts across
   all schedulers before changing a deliberately talkative personality. Reopen
   scene-dependent inquiries when their evidence expires or the scene changes;
   do not expire durable facts indiscriminately. Preference learning should use
   trustworthy outcomes and remain inspectable/reversible; an arbitrary +0.02
   reward for declaring a mission complete invites self-reinforcing errors.
6. **Recovery evidence and power.** Add a boot/session identifier and correlate
   fresh reset evidence with observed link faults. Test reboot versus radio loss
   without claiming a software hold fixes electrical resets. Measure supply
   voltage under motion load, not just unloaded battery voltage.

## Validation and limits

- 95 JavaScript suites pass, including delayed-ACK heartbeat/Stop races,
  navigation starvation, burst limits, direct Stop queue cancellation, latest
  archive retrieval and tool discovery.
- 434 Python tests pass, including exact commanded-output retention, stale lease
  rejection, explicit release and repeated reconnect cleanup.
- Nine Java unit tests, debug APK assembly and Android lint pass.
- No phone installation, Pico flash, floor movement, live provider conversation,
  speech playback or power measurement was performed for this release.
- A prolonged fault hold can leave a joint loaded; physical stability and servo
  temperature remain commissioning questions. Existing explicit release remains
  available. A three-second supervision lease is retained. Holding ends on power loss or the existing hard reset after ten consecutive reconnect failures; retained goal recovery on the phone continues, but PWM cannot survive a Pico reboot.
