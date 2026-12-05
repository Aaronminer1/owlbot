# 7.78: retain walking sessions through camera recovery

A temporary camera shutdown previously ended an autonomous approach and sent the executive back through slow tool rounds. The session now keeps its destination and accumulated cycle count while waiting for the camera. Cooling waits require a sustained cool interval before reopening; a new aligned frame and the existing freshness check are required before movement resumes.

Camera recovery applies to initial clearance, moving previews, and stopped steering rechecks. Camera lifecycle changes during capture or inference invalidate the result explicitly. Ambient perception yields for the whole walking session, including recovery. Existing owner Stop, rest, motor authority, controller configuration validation, thermal thresholds and image freshness remain authoritative. No firmware update is required.

This removes model calls from temporary camera recovery; it does not make an overloaded provider faster or prove arrival. Camera recovery status is available in the executive snapshot. A failed halt is not converted into permission to resume.

Regression coverage includes long cooling, oscillating thermal readings, retained target/progress, fresh blocked-path veto, changed calibration, correction rechecks, lifecycle loss on both vision routes, pending-reopen cancellation, and connection recovery during camera waits. Physical thermal duty cycle remains a hardware measurement, not a unit-test result.
