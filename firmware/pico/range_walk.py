"""Local forward-walk interlock. No network, model, PWM or calibration writes."""


class RangeWalkGuard:
    MAX_AGE_MS = 500

    def __init__(self, sensor, config):
        if (not isinstance(config, dict) or type(config.get('version')) is not int
                or config['version'] != 1 or config.get('mount') != 'body_forward'):
            raise ValueError('range_walk_requires_fixed_forward_sensor')
        stop = config.get('stop_mm')
        offset = config.get('front_offset_mm', 0)
        if (type(stop) is not int or not 100 <= stop <= 1000
                or type(offset) is not int or not 0 <= offset <= 500):
            raise ValueError('invalid_range_walk_threshold')
        if sensor is None:
            raise ValueError('range_walk_not_supported')
        self.sensor = sensor
        self.stop_mm = stop
        self.offset_mm = offset
        self.resume_mm = stop + 100
        self.last = None

    def check(self, starting=False):
        raw = self.sensor.status()
        distance, age = raw.get('distance_mm'), raw.get('age_ms')
        valid = (raw.get('enabled') is True and raw.get('status') == 'echo'
                 and type(distance) is int and 20 <= distance <= 4000
                 and type(age) is int and 0 <= age <= self.MAX_AGE_MS)
        forward = distance - self.offset_mm if valid else None
        reason = None if valid else 'range_unavailable'
        if valid and forward <= (self.resume_mm if starting else self.stop_mm):
            reason = 'range_obstacle'
        self.last = dict(reason=reason, sensor_status=raw.get('status'),
                         distance_mm=distance if valid else None,
                         forward_mm=forward, age_ms=age,
                         stop_mm=self.stop_mm, resume_mm=self.resume_mm)
        return reason
