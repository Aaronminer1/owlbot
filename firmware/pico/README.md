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
