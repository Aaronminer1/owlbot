"""Bounded steering mixed into the two supported slide strokes.

The taught A/B diagonal mapping is supplied by the owner-configured phone.
No angle estimate, PWM at construction, or changes to saved calibration.
"""
import json


class WalkingSteering:
    MAX_FRACTION = 0.32

    def __init__(self, channels, steps, config):
        if not isinstance(config, dict):
            raise ValueError('invalid_walking_steering')
        self.channels = channels
        self.base = list(steps)
        ch = config.get('channel')
        if type(ch) is not int or not 0 <= ch <= 15 or ch in [s['channel'] for s in steps]:
            raise ValueError('steering_requires_separate_turn_channel')
        c = channels.channels[ch]
        keys = ('name', 'a_name', 'b_name', 'a_us', 'b_us', 'center_us')
        if not c['enabled'] or not c['calibrated'] or c['name'].strip().lower() not in ('turn','body turn','rotation') or config.get('binding') != {k:c[k] for k in keys}:
            raise ValueError('steering_calibration_changed')
        ends = {c['a_name'].lower():c['a_us'], c['b_name'].lower():c['b_us']}
        if set(ends) != set(('open', 'closed')):
            raise ValueError('steering_needs_open_closed')
        self.channel = ch
        self.closed, self.open = ends['closed'], ends['open']
        # Respect the existing body's turn power/speed limit during steering.
        self.speed_limit = 600
        try:
            with open('turn_settings.json') as f:
                speed = json.load(f)['speed_limit_us_s']
            if type(speed) is not int or not 20 <= speed <= 1600:
                raise ValueError('invalid_turn_speed_limit')
            self.speed_limit = speed
        except OSError as error:
            if not error.args or error.args[0] != 2:
                raise ValueError('turn_settings_unreadable')
        except (KeyError, TypeError):
            raise ValueError('turn_settings_invalid')
        self.pattern = 'b'
        self.fraction = 0
        self.apply(self.validate_update(config))

    def validate_update(self, update):
        if update is None:
            return {'pattern':self.pattern, 'fraction':0}
        if not isinstance(update, dict) or update.get('pattern') not in ('a', 'b'):
            raise ValueError('invalid_steering_pattern')
        fraction = update.get('fraction')
        if type(fraction) not in (int, float) or not 0 <= fraction <= self.MAX_FRACTION:
            raise ValueError('steering_fraction_must_be_0_to_0.32')
        return {'pattern':update['pattern'], 'fraction':fraction}

    def apply(self, update):
        if update['fraction']:
            self.pattern = update['pattern']
        self.fraction = update['fraction']
        self.partial_open = round(self.closed + (self.open-self.closed)*self.fraction)

    def sequence(self):
        # A opens on the second taught diagonal; B on the first. Rotating the
        # whole cycle preserves the forward slide/foot pairing and allows both
        # directions to close before the all-feet-down camera boundary.
        return self.base[5:]+self.base[:5] if self.pattern == 'a' else list(self.base)

    def target(self, offset):
        if offset not in (2, 7):
            return None
        return {'channel':self.channel, 'pulse_us':self.partial_open if offset == 2 else self.closed}
