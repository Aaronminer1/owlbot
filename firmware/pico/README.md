# Experimental shared Pico body controller — 7.20-supervision-hold

Start with [the controller review guide](../../docs/PICO-CONTROLLER.md).
This is OwlBot's adaptation of the GrowBot protocol/driver for a calibrated
slide-driven body, not official GrowBot firmware or a universal servo map.
It uses the repository's PolyForm Noncommercial license and retained upstream
notices. No model weights, MicroPython binaries or device configuration are bundled.

## Current fixed-phone body

The current wiring is left rear leg channel 0, left front leg 1, right rear leg 2,
right front leg 3, Turn 4, and Slide 5. Pan/tilt and the ultrasonic sensor are
currently absent. This is a wiring reference, not embedded calibration: commission
channel names, endpoints, physical turn direction and the walking plan on each body.
The phone uses its front/selfie camera in the tested mount. Select the camera that
actually faces forward on yours. Legacy head-capable layouts remain supported.

Walking steering uses calibrated Closed/Open travel and returns to Closed during
the gait. The firmware maximum is 0.32; app correction preferences remain local.
Reset diagnostics record hardware reset evidence separately from radio recovery.
See [the 7.76 audit update](../../docs/UPDATE-7.76.md) for supervision holds and reconnection behavior.

## Files and ownership

| Files | Responsibility |
|---|---|
| main.py / relay_chip.py | Identical entrypoints: Wi-Fi/TLS/WebSocket, dispatch, heartbeats, recovery |
| PicoRobotics.py | GPIO/PCA9685 output, calibration and retained head ports |
| servo_channels.py | Saved channel names/endpoints and paced output |
| walking_steering.py | Phase-synchronized walking correction, capped at 32% of calibrated turn travel |
| named_gait.py / named_turn.py | Taught walking sequence and bounded turn with return Closed |
| pico_head.py / gimbal_engine.py | Paced head positioning and optional holding; head cap 400 microseconds/second |
| body_bow.py / body_handoff.py | Calibrated front-leg/head bow and motion ownership handoff |
| ultrasonic.py | Optional HC-SR04 acquisition, bounded timeout and freshness; not camera semantics |
| shared_body.py | Versioned high-level command translation; no phone vision on the Pico |
| stock_body.py / stock_fanout.py | Original GrowBot L/R posture/alternating-support interpretation |
| stock_commands.py | Exact saved-gesture encoding and explicit turn/spin aliases |
| dog_engine.py | Legacy six-servo intent engine; default map is not the commissioned body map |

## Before installation

Disconnect servo power and pause the controlling app. Back up the Pico's current
files outside Git. Use MicroPython for **your exact wireless Pico board**; the
maintainer's test used Pico 2 W with MicroPython 1.28.0.

Copy the Python modules in this directory (including `walking_steering.py`) to the Pico filesystem, choosing
`main.py` as the boot entrypoint. `relay_chip.py` is an identical source mirror,
not a second service to launch. Create a local `secrets.py` from the example.
Do not upload the entire repository or overwrite existing calibration blindly.
No installer in this publication connects to or drives a physical device.

Calibrate your actual board channels/endpoints with the body-control UI and
save a compatible named walking plan. Runtime files such as servo_channels.json,
named_walk.json, dog_cal.json, dog_gait.json and gaze_cal.json are intentionally absent.
The firmware's legacy defaults are NOT permission to power an uncalibrated body.
No boot sweep runs in this build, but explicit incoming commands can emit PWM.

For GrowBot's saved turn/head commands, copy the disabled example to a local
`stock_commands.json`, commission direction, head inversion, travel and
holding on your mechanism, then opt in. `pattern_a_direction` must be verified
physically as left or right. `turn_fraction` is calibrated linkage travel
(0.02–0.60), not heading degrees. A heavier head may need holding enabled;
holding consumes power and requires a suitable servo and supply.

The eight saved gestures use `stock_commands.frames(op)`, with op 1–8 matching
`NAMES`. Export their exact dictionaries into the robot's existing saved-gesture
configuration; do not improvise the framing numbers. No GrowBot website patch
is required. Existing arbitrary L/R spin-policy streams do not carry direction
names and are NOT automatically converted to turns.

Head movements are paced independently of gait speed; the current 400
microseconds/second cap is not angular speed. Calibrate endpoints and center on
the actual mount before powering it. The reverse gait and front-leg/head bow
also require compatible saved channel assignments and limits.

Ultrasonic acquisition is optional and disabled without configuration. See
`ultrasonic.py` for its supported board/pin checks and settings. The commissioned
remap is trigger GP28, echo GP21; the older GP19/GP18 pair is also supported.
Verify voltage-safe sensor interfacing for your exact board before connecting
an echo wire; never assume Pico and Pico 2 GPIO have identical electrical limits.
Owner calibration and sensor configuration are not included. A reading describes
one beam at the current head pose, not a complete occupancy map or a person ID.

## Continuous walking with a fixed forward range sensor

Pico firmware 7.21 adds opt-in `range_guard` protocol 1 to `walk_run`.
The phone must select **Continuous walking with body ultrasonic stop** and
confirm the sensor is body-mounted and faces forward. Camera mode remains the
default, and backward walking still requires its existing camera supervision.

A range walk starts with a stationary route image and a fresh local echo.
The Pico then checks range before advancing servo outputs, without waiting for
camera approval between strides. The default stop distance is 300 mm from the
configured front of the body; starting again requires 100 mm more clearance.
An obstacle, invalid echo, or reading older than 500 ms cancels queued movement
and holds the current outputs. Clearing the beam does not restart the robot.
No echo is unknown range, not evidence of clear floor.

The phone retains its destination, requests a new image after an obstacle stop,
and can choose a calibrated turn followed by a fresh, locally checked approach.
If a close obstacle hides the turning routes, the phone can use its rear camera
to approve one backward cycle at a time (at most six before fresh forward
progress), restore the forward camera, and reassess. Backward clearance is never
inferred from the forward ultrasonic beam. A chosen detour side is retained
unless a new image explicitly reports it obstructed. Blocked/uncertain floor
takes priority over a contradictory nearby-target label.

Sensor failures retry without blind turning. Periodic cloud observations run
without blocking strides; scene hazards or 30 seconds without a usable scene
observation also stop travel. Existing owner Stop, sleep, motor authority and
continuous-walk lease remain authoritative. Sonar covers one forward beam and
does not measure side clearance, stairs, balance, or actual distance traveled.

Install the matching `main.py`, `named_gait.py`, `range_walk.py`,
`servo_channels.py`, `named_turn.py`, and `stock_commands.py`. Back up and
compare the actual controller files before installation, preserving calibration,
gaits, Wi-Fi and `ultrasonic.json`. This mode requires physical stop and recovery
tests on the installed robot; host simulation alone is not commissioning.

## Named-motion speed controls

Firmware 7.22 accepts saved named-walk speeds through 3200 microseconds per
second. Existing pace names retain their previous values; ordinary travel uses
the saved walking speed. The higher ceiling applies only to the named gait
lane. Calibration, head movement, manual moves and stock GrowBot motion retain
their existing limits. Servo endpoints, lift and steering fraction do not change.

`dog_cal` / `turn_speed` with integer `speed_us_s` (20-3200) saves the independent
turn limit without moving. It refuses changes during motion and persists the
setting atomically. Turn speed remains the lower of saved walking speed and
this turn limit. The phone exposes Save turn speed in Drive Robot; old firmware
is refused before writing. Faster rates require physical testing under load;
commanded timing does not prove proportional physical travel.

## Host tests (no hardware)

From the repository root:

```text
python -m unittest discover -s tests -p "test_*.py"
```

These tests use fake clocks/boards and temporary calibration. Do NOT import
`main.py` on a connected MicroPython board as a test: its top level starts
the controller. No owner configuration, device IDs or recordings are fixtures.

## Security and electrical limits

The stock relay uses a short chip-derived pairing identifier, not an
owner-controlled strong authorization token. The current MicroPython TLS setup
uses SNI but does not explicitly configure certificate validation. Treat the
relay, network and paired clients as part of the trust boundary; do not expose
this experimental controller as a security-sensitive or unattended robot.
The saved-gesture checksum is framing, not authentication.

Servo power is separate from USB logic power. An ACK is a command response,
not proof of powered servos, measured travel, balance or obstacle clearance.
The driver's optional VSYS helper is not a servo-rail measurement and is not
used as verified battery telemetry here. Stop/release semantics and physical
power isolation must be tested on each installation.


## Steering during ultrasonic walking

Firmware 7.23 advertises `range_steering_protocol: 1`. The phone can send
`walk_steering` with the current `run_id`, image `capture_offset_ms` relative to
the walk acknowledgement, and a bounded `steering` pattern/fraction. This is
heading advice, never a visual grant or a replacement for range supervision.
Updates must arrive within 2500 ms of capture and apply only at a complete
all-feet-down stride boundary. They neither restart the gait nor refresh its
movement lease. Duplicate, stale, wrong-run and idle updates are rejected.
An applied correction expires six seconds after capture; the next boundary
restores the run's starting trim if no fresh correction arrives. Stop and
range faults discard queued corrections. Calibration and the existing 32%
steering cap remain unchanged.

Phone 7.85 plans the destination independently of immediate floor clearance,
with pictures and inference running alongside the walking loop. A selected
fixed correction is the starting trim during destination navigation; camera
heading adjusts it within the firmware cap. Explicit fixed-correction walks
with course correction disabled retain the selected constant setting.
Destination recognition must identify the specific target; an absent target
is unknown rather than an invented center heading. Route images use up to
640 pixels of width. Ollama Cloud navigation uses the same bounded navigation
request schedule as supported OpenAI routes, and provider cooldown remains
authoritative.

Commissioning: the user confirmed smooth uninterrupted movement during the
7.84 28-stride camera/planner test. 7.85/7.23 passed automated tests and
stationary device checks, but physical bidirectional steering validation is
pending battery charging. Controller acknowledgements do not prove body yaw.


## Phone gyro heading feedback

Phone 7.86 adds relative yaw feedback to the existing 7.23 steering protocol;
no Pico replacement is needed. It projects native gyroscope readings onto
the gravity axis, removes a short stationary bias estimate, and samples at
50 ms independently of network/model requests. Bounded steering commands
are sent at most four times per second and still apply at Pico stride
boundaries. `capture_offset_ms` carries the fresh heading-sample timestamp
for gyro updates; it remains a freshness check, never forward clearance.

The selected trim is feed-forward, with bounded proportional heading and
rate feedback around it. Native sample freshness and sampling continuity
are checked. A lost camera target retains the chosen relative heading; a
fresh visible target can change the heading setpoint using heading history
from its actual capture time. Stop, Sleep, faults and run completion cancel
the sampling timer. Range and independent floor checks remain authoritative.
The implementation does not use compass azimuth or an on-phone vision model.

Physical validation on 2026-12-05: phone 7.86 and Pico 7.23 completed
17 strides in one continuous run without camera-boundary waits or connection
recovery. Applied steering changed from the 30% starting trim into the low
20% range during measured right drift and back up to 32% during left drift.
The final relative gyro heading was approximately -2.2 degrees; this is an
inertial estimate, not external position tracking. The user confirmed the
walk was "Smooth and much straighter." The bounded test ended stopped with
gyro sampling inactive. Camera-based destination following remains distinct
from this verified straight-heading test.


## Destination arrival

Phone 7.87 checks a specific destination before starting, before any blocked
path detour, and after a moving route image flags inspection readiness. A
new stationary image must identify the actual target and its approach area,
with no intervening object, before the session ends as arrived for inspection.
This does not require sonar to hit the shelf: its beam can pass underneath or
measure something behind it. A distant visible target, absent target, or bag
in front of the target is not arrival. False moving candidates receive a
ten-second retry interval; they do not become detours.

`arrivalConfirmed` records a visual inspection-place assessment with its
evidence and `distanceMeasured:false`; it is distinct from surveyed physical
position. Owner Stop cancels pending confirmation and cannot be overwritten
by a late model result. No gyro, speed, calibration or Pico changes are needed.

Physical approach test on 2026-12-05: phone 7.87 completed 30 strides in one
Pico run, stopped on a moving arrival candidate, and confirmed the car shelf
with a fresh stationary image. There were no detour turns, reverse steps,
connection recoveries, or manual stop requests. The gyro sampler stopped
with the gait. The camera showed the car shelf in front; exact stand-off
distance was not measured.

User review of that 30-stride test rejected the stopping distance as too far.
The first visual-arrival threshold therefore did not pass physical acceptance;
close-approach threshold tuning is in progress.

Phone 7.88 tightens arrival to close inspection after the user identified the
7.87 stopping place as about four feet away. Substantial traversable foreground
floor now rejects both a moving candidate and stationary arrival, even when
the car is recognizable. Arrival checks also use their own sensor-context
instruction rather than the one-stride floor-clearance instruction. The known
four-foot image is rejected by the revised cloud assessment.

### Measured proximity gate (phone 7.89, 2026-12-05)

The 7.88 prompt-only revision still stopped after three strides with a 1221 mm forward echo. The owner clarified that four feet was the current distance, not the requested viewing distance. Arrival now requires the fresh stationary target/approach image plus a valid forward echo within 100 mm of the configured stopping clearance (capped at 500 mm). With the current 300 mm stop and 60 mm sensor offset, this means a raw echo at or below 460 mm. A moving camera arrival candidate beyond this range does not interrupt the gait. Sonar only corroborates nearby geometry; target distance is explicitly unverified. Invalid or stale range cannot establish arrival, and local obstacle stopping remains independent. Physical acceptance of this revision is pending.

### Floor results and nearest-floor assessment (phone 7.90, 2026-12-05)

Prompt-only classification still confused distant shelving with immediate foot-placement blockage. The clearance prompt now begins with the nearest connected floor and the owner's measured approximately 32 mm travel per stride. In a live runtime trial, Andrew then completed 21 continuous strides to the car shelf; the local sonar stopped him at roughly 366 mm raw range. The owner confirmed about one foot away and smooth movement. A mistaken assistant-supplied target description, "white model car", rejected the silver chassis close-up; a fresh stationary check with the correct wheeled-chassis description matched it.

The return toward the door completed 38 continuous strides without connection recovery; the assistant stopped from camera review. The owner confirmed smooth motion but rejected the stopping location, clarifying center of the doorway followed by facing the car counter. A small heading change and two four-stride moves positioned the robot nearer the opening, followed by the requested turn. Exact doorway centering remains externally unverified; this was supervised positioning, not proof of automatic doorway arrival.

On the next requested car approach, 44 strides completed in one continuous run with dynamic gyro steering and no connection recoveries or stop-and-turn corrections. A camera blockage caused a halt near the shelf, and a fresh matching arrival image was rejected at 465 mm raw range because the gate was 460 mm. The assistant stopped the pending detour. Version 7.90 extends the corroboration allowance from 100 to 150 mm above stopping clearance, still capped at 500 mm front clearance. The current 300 mm stop and 60 mm offset yield a 510 mm raw arrival limit. A fresh stationary camera check at 465 mm then confirmed the correct chassis with no intervening obstacle. The revised threshold has stationary live verification; automatic arrival after another moving run is not yet physically verified.

53 selected private-source suites pass, including the range-noise case, arrival identity, camera contracts, gyro steering and Stop. Android assemble, unit tests and lint are checked separately. Logs and trial telemetry are in the local OwlBot-Arrival-2026-12-05 output directory. No Pico firmware change was required.

Phone 7.90-nearest-floor (243) was installed with matching signer and packaged-source verification. Android build, unit tests and lint passed. Post-install checks confirmed the Pico connected, both motion engines idle, 3200 walking / 1600 turning speeds retained, 30% baseline trim and cloud vision retained. APK SHA256: `5ae6d3e82e84b00e6544e31631927e3bcf7b3de724cc3aab9f445b7d4a277808`.

### Automatic car arrival physically accepted (phone 7.90, 2026-12-05)

A subsequent floor round trip used the installed 7.90 code without runtime patches. Outbound doorway travel completed 45 continuous strides; the assistant stopped that leg because the vision route was drifting toward the dark opening beyond the intended threshold. Automatic doorway arrival therefore remains unresolved. After turning back, the car approach completed 44 continuous strides in a single run. The session stopped automatically with `arrivalConfirmed: true`, a fresh stationary image identifying the silver wheeled chassis, and a valid raw echo of 501 mm (441 mm after front offset; arrival limit 450 mm). The return leg had no manual stop, range-obstacle fault, detour, backstep, or connection recovery. Both gait engines were idle afterward.

The owner confirmed "Yes—good distance and smooth" and "he arived and stoped." This supersedes the prior pending physical acceptance for automatic car arrival, but does not establish general destination or doorway recognition accuracy. Evidence: local `outputs/OwlBot-Arrival-2026-12-05/7.90-roundtrip-car-success.json` and `7.90-roundtrip-door.json`. At the owner's end-of-night charging request, rest mode was set, the mind and camera stopped, and the body link was suspended. No firmware or app source changes were made during this round-trip test.
