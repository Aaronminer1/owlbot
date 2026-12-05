# 7.90: continuous walking, heading correction and close arrival

The Pico can now walk continuously under a local forward ultrasonic guard while the phone takes pictures and plans the route during movement. This removes the per-stride wait for cloud vision in that mode. Camera-gated walking remains available; stale or unavailable range stops sensor-supervised motion.

## What changed

- Pico 7.23 reads WebSocket frames incrementally so delayed network bytes do not monopolize actuator updates. Diagnostic counters distinguish loop delays, reconnects and device restarts.
- Continuous walking keeps its independent control lease and local range guard. Startup engages the saved down positions, uses paired-foot phases, and retains owner calibration. Walking and turning speed controls are separate.
- Phone gyro samples are projected onto gravity and integrated on a 50 ms sampler. Bounded steering updates are applied at stable stride boundaries without restarting the gait. Camera route advice adjusts the heading target while walking.
- Arrival requires a fresh stationary image identifying the destination and approach, with no intervening obstacle. In forward ultrasonic mode it also needs a fresh nearby echo. The echo corroborates proximity; it does not identify the target or measure its exact distance.
- Arrival is checked before selecting a detour. Distant camera arrival claims do not stop continuous walking. The nearest-floor prompt separates the next foot-placement patch from furniture at the far end of open floor.
- Saved destinations survive involuntary link and camera recovery. Stop, rest, owner motor authority and canceled generations remain authoritative.

## Accepted physical result

On December 5, Andrew returned to a model-car shelf in one continuous 44-stride run. He stopped automatically, took a stationary image, identified the chassis and confirmed arrival. There was no manual stop, ultrasonic obstacle fault, detour, backstep or connection recovery on that return leg. The owner confirmed a good stopping distance and smooth movement.

The arrival sample was 501 mm from the sensor, or 441 mm after its 60 mm front offset. With a 300 mm local stop, arrival allows 150 mm extra clearance (capped at 500 mm total front clearance); this trial's arrival limit was 450 mm. This tolerance resolved a previous false rejection just 5 mm beyond the older cutoff. The emergency/local obstacle threshold was not raised or disabled.

See the [test record](testing/2026-12-05-roundtrip.json) and [next-session handoff](HANDOFF.md). The public record contains selected metrics, not private camera frames, calibration or device exports.

## Remaining limits

Automatic doorway arrival is not solved: on the outbound 45-stride leg the assistant stopped Andrew when route recognition drifted toward a dark opening beyond the intended threshold. A single successful car approach does not validate arbitrary destinations. Turn cycles are not measured angles; camera checks were needed to finish both turnarounds. Mechanical play and surface changes still affect heading. The physicalArrivalVerified status field stays false because there is no external positioning system; the owner's observation is recorded separately.

The nearest-floor prompt currently includes this prototype's owner-measured approximate 32 mm travel per stride. Other bodies need their own measurement before reusing that assumption. Full autonomous exploration and conversational initiative were not tested: the mind loop stayed off during controlled motion tests.

## Validation and versions

- 111 JavaScript suites, 455 Python tests, and the laptop bridge dry run passed.
- Community Android assembleDebug, testDebugUnitTest and lintDebug passed.
- The private phone build also passed 53 selected source suites, Android tests/build/lint, packaged-asset and signer checks, and the physical trial above.
- Community source: 7.90-community / 243. Installed test phone: 7.90-nearest-floor / 243. Controller: 7.23-moving-steering. Private provider/voice extensions and credentials are not part of the public release.
