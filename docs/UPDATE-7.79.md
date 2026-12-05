# 7.79: cloud walking without unused heading work

Cloud navigation has a separate walking-model setting and never falls back to the installed phone model. The selected conversation model is unchanged. Fixed steering now requests only fresh clearance and destination proximity, since it does not use visual heading. Adaptive steering and detours retain their detailed checks.

The clearance-only cloud response is exactly one of C (visible clear patch), B (blocked), U (uncertain), or T (destination nearby). All four pass through the existing movement gate; T is rejected when no destination exists. Only this clearance-only request uses low image detail. The freshness deadline, thermal policy, owner Stop and calibration remain unchanged.

The flight recorder accepts known model identifiers so latency samples can be compared without storing prompts or image data. A faster response is not evidence of accurate perception; stationary obstruction checks and measured boundary waits are required when evaluating a model. Cloud latency can still cause pauses, and the software does not extend stale-image validity to conceal them.
