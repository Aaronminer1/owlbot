import json,unittest
from unittest.mock import patch
import test_named_gait as fixtures
from named_turn import NamedTurn

class FasterNamedMotionTests(unittest.TestCase):
    setUp=fixtures.NamedWalkTests.setUp
    tearDown=fixtures.NamedWalkTests.tearDown
    bound=fixtures.NamedWalkTests.bound
    def test_turn_speed_persists_without_pwm_and_rejects_active_change(self):
        turn=NamedTurn(self.channels)
        turn.configure_speed(1600)
        self.assertEqual(NamedTurn(self.channels).speed_limit,1600)
        for v in [True,0,3201,1600.5]:
            with self.assertRaises(ValueError):turn.configure_speed(v)
        turn.running=True
        with self.assertRaisesRegex(ValueError,'stop_movement'):turn.configure_speed(3200)
        turn.running=False
        with patch('named_turn.os.replace',side_effect=OSError('disk failed')):
            with self.assertRaises(OSError):turn.configure_speed(3200)
        self.assertEqual(turn.speed_limit,1600)
        self.assertEqual(self.board.writes,[])
    def test_faster_cap_only_for_named_motion(self):
        target=[dict(channel=self.order[0][0],position='Down')]
        self.channels.move(target,speed=3200)
        self.assertEqual(self.channels.speed,1600)
        self.channels.hold('test')
        self.channels.move(target,speed=3200,named_motion=True)
        self.assertEqual(self.channels.speed,3200)
        with self.assertRaises(ValueError):self.channels.move(target,speed=3200,named_motion=True,calibration=True)
        with self.assertRaises(ValueError):self.channels.move(target,speed=3200,named_motion=True,stock_walk=True)
    def test_faster_walk_keeps_same_endpoints_and_reduces_elapsed_time(self):
        durations=[]
        class Sensor:
            def status(self):return dict(enabled=True,status='echo',distance_mm=1000,age_ms=0)
        self.gait.range_sensor=Sensor()
        saved=json.dumps(self.channels.channels)
        for speed in (1600,3200):
            self.channels.stop()
            self.plan.update(speed_us_s=speed,paired_feet=True,cycles=3,settle_ms=5)
            self.gait.save(self.plan)
            self.gait.start(path_clear=True,range_guard=dict(version=1,mount='body_forward',stop_mm=300))
            before=self.now
            while self.gait.running and self.now-before<30000:
                self.now+=20;self.channels.step();self.gait.step()
            self.assertIsNone(self.gait.error)
            self.assertEqual(self.gait.status()['completed_cycles'],3)
            durations.append(self.now-before)
        self.assertLess(durations[1],durations[0]*.85)
        self.assertEqual(json.dumps(self.channels.channels),saved)

if __name__=='__main__':unittest.main()
