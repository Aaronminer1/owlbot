# Andrew: next-session handoff

Saved December 5, 2026 after the owner ended testing for overnight charging. Start with [7.90 changes and validation](UPDATE-7.90.md) and the [accepted round-trip result](testing/2026-12-05-roundtrip.json).

## End state

Andrew was stopped in front of the car shelf. Rest mode was set, the mind and camera were stopped, and the body link was suspended. The owner planned to shut down the phone and charge both phone and robot. Physical power-off and charging completion are not remotely verified. Do not resume an old walking session automatically.

## Keep these settings

Phone 7.90, Pico 7.23-moving-steering; walking speed 3200 microseconds/second, turning speed 1600; saved right steering baseline 30%, with gyro correction adjusting either way while walking. Preserve the calibrated servo endpoints. Front/selfie camera faces forward; phone and forward ultrasonic sensor are fixed to the body. Cloud vision is selected, without on-device vision. Local obstacle stop is 300 mm of front clearance with 60 mm sensor offset.

Servo channels: left rear 0, left front 1, right rear 2, right front 3, turn 4, slide 5. Pan/tilt are removed. These are the tested prototype's assignments, not universal wiring.

## What passed

The final return to the car completed 44 continuous strides and stopped automatically with fresh target recognition and range corroboration. The owner accepted the distance and smooth motion. No detours, backsteps, manual stop or connection recovery occurred on that leg. The installed code was used without runtime patches.

## What to work on next

1. Confirm charging is complete, the current floor/bench placement, camera orientation and live Pico connection before new motion. Check firmware/app versions and retained calibration read-only. No additional firmware flash is required for the saved 7.90 test configuration.
2. Repeat the accepted car approach from a comparable starting area to assess consistency, recording automatic arrival separately from manual or local-obstacle stops.
3. Fix doorway recognition: the intended destination is the center of the actual doorway opening/threshold, not the dark opening or closed door visible beyond it. The outbound leg still required assistant intervention. Do not count that leg as autonomous arrival success.
4. Evaluate turn heading from actual sensor/camera feedback instead of assuming a fixed body angle per taught turn cycle.
5. Resume conversation/exploration testing separately; its silence during these trials was intentional, not a verified speech fault. Preserve the owner's selected model and voice.

Raw telemetry and the detailed photos remain in the local experiment workspace; the repository contains an allowlisted summary. Never publish phone state exports, keys, calibration or household camera images.
