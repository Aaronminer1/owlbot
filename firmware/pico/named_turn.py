"""One owner-taught diagonal turn. No guessed opposite-direction gait."""
from named_gait import NamedGait
import time
import json
import os

class NamedTurn(NamedGait):
    def __init__(self, channels):
        super().__init__(channels, 'named_turn.json')
        self.plan=None
        self.error=None
        self.speed_limit=1600
        self.settings_error=None
        try:
            with open('turn_settings.json') as f:settings=json.load(f)
            speed=settings['speed_limit_us_s']
            if type(speed) is not int or not 20<=speed<=3200:
                raise ValueError('invalid_turn_speed_limit')
            self.speed_limit=speed
        except OSError as error:
            if not error.args or error.args[0]!=2:self.settings_error='turn_settings_unreadable'
        except (ValueError,KeyError,TypeError):
            self.settings_error='turn_settings_invalid'

    def configure_speed(self, speed):
        if type(speed) is not int or not 20 <= speed <= 3200:
            raise ValueError('turn_speed_must_be_20_to_3200')
        if self.running or self.channels.active is not None or self.channels.queue:
            raise ValueError('stop_movement_before_changing_turn_speed')
        with open('turn_settings.json.tmp','w') as f:
            json.dump(dict(speed_limit_us_s=speed),f)
        getattr(os,'replace',os.rename)('turn_settings.json.tmp','turn_settings.json')
        self.speed_limit=speed
        self.settings_error=None
        return self.status()

    def start_turn(self, walk, turn_channel, binding, pattern='a', fraction=1):
        if self.settings_error:raise ValueError(self.settings_error)
        if self.running: raise ValueError('turn_already_running')
        if pattern not in ('a','b'): raise ValueError('unknown_turn_pattern')
        if type(fraction) not in (int, float) or not 0.02 <= fraction <= 1:
            raise ValueError('turn_fraction_must_be_0.02_to_1')
        self.validate(walk)
        steps=walk['steps']
        expected=['up','up','back','down','down','up','up','forward','down','down']
        if len(steps)!=10 or [s['position'].lower() for s in steps]!=expected:
            raise ValueError('turn_needs_taught_diagonal_walk')
        if not all(steps[a]['channel']==steps[b]['channel'] for a,b in ((0,3),(1,4),(2,7),(5,8),(6,9))):
            raise ValueError('invalid_diagonal_bindings')
        roles=[steps[i]['channel'] for i in (0,1,5,6)]
        if type(turn_channel) is not int or not 0<=turn_channel<=15 or len(set(roles+[steps[2]['channel'],turn_channel]))!=6:
            raise ValueError('turn_requires_separate_calibrated_output')
        c=self.channels.channels[turn_channel]
        keys=('name','a_name','b_name','a_us','b_us','center_us')
        if not c['enabled'] or not c['calibrated'] or binding!={k:c[k] for k in keys}:
            raise ValueError('turn_channel_changed_reload_settings')
        endpoints={c['a_name'].lower():c['a_us'],c['b_name'].lower():c['b_us']}
        if set(endpoints)!=set(('open','closed')): raise ValueError('label_turn_endpoints_open_and_closed')
        def turn_step(pulse):
            return dict(channel=turn_channel,position=c['a_name'] if pulse==c['a_us'] else c['b_name'],binding=dict(binding))
        # Both patterns start and finish CLOSED. Swap supporting diagonals to
        # reverse yaw; physical left/right is identified on the assembled robot.
        first,second=((5,6,8,9),(0,1,3,4)) if pattern=='a' else ((0,1,3,4),(5,6,8,9))
        sequence=[steps[first[0]],steps[first[1]],turn_step(endpoints['open']),steps[first[2]],steps[first[3]],
                  steps[second[0]],steps[second[1]],turn_step(endpoints['closed']),steps[second[2]],steps[second[3]]]
        plan=dict(version=1,name='Taught Turn',cycles=1,steps=sequence,
                  # An optional per-body turn limit does not alter walking pace.
                  speed_us_s=min(walk.get('speed_us_s',150),self.speed_limit),lift_percent=walk.get('lift_percent',50),
                  paired_feet=True,settle_ms=walk.get('settle_ms',20))
        self.validate(plan)
        if self.channels.active is not None or self.channels.queue: raise ValueError('movement_active')
        self.plan=plan
        self.pattern=pattern
        self.turn_channel=turn_channel
        self.fraction=fraction
        self.partial_open=round(endpoints['closed']+(endpoints['open']-endpoints['closed'])*fraction)
        self.lease_at=time.ticks_ms()
        super().start(bench=True)
        # The parent recognizes walking labels only. This exact validated
        # ten-step turn has the same paired phase indices; preparation is single.
        self.paired=True
        return self.status()

    def _target(self, step):
        if step['channel']==self.turn_channel and step['position'].lower()=='open':
            return dict(channel=self.turn_channel, pulse_us=self.partial_open)
        return super()._target(step)

    def keepalive(self, run_id):
        if not self.running or run_id!=self.run_id: raise ValueError('no_matching_turn')
        if time.ticks_diff(time.ticks_ms(),self.lease_at)>3000:
            self.hold_fault('turn_control_timed_out');raise ValueError(self.error)
        self.lease_at=time.ticks_ms()
        return self.status()

    def step(self):
        if self.running and time.ticks_diff(time.ticks_ms(),self.lease_at)>3000:
            self.hold_fault('turn_control_timed_out');return
        super().step()

    def status(self):
        result=super().status()
        result.update(available=True,kind='taught_turn',direction='unverified',return_endpoint='closed',
                      turn_speed_control=1,turn_max_speed_us_s=3200,turn_speed_limit_us_s=self.speed_limit,turn_settings_error=self.settings_error,
                      turn_protocol=2,pattern=getattr(self,'pattern',None),
                      partial_turn=True,turn_fraction=getattr(self,'fraction',1))
        return result
