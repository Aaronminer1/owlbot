import unittest
import test_walking_steering as fixtures

class RangeSteeringTests(unittest.TestCase):
    setUp = fixtures.WalkingSteeringTests.setUp
    setUpBase = fixtures.WalkingSteeringTests.setUpBase
    tearDown = fixtures.WalkingSteeringTests.tearDown
    bound = fixtures.WalkingSteeringTests.bound
    config = fixtures.WalkingSteeringTests.config
    advance_until = fixtures.WalkingSteeringTests.advance_until

    def tick(self, n=1):
        for _ in range(n):
            self.now += 20
            if self.gait.running and self.gait.continuous and self.now % 500 == 0:
                self.gait.keepalive(self.gait.run_id)
            self.gait.supervise_range(); self.channels.step(); self.gait.step()

    def start(self):
        class Sensor:
            distance=1000
            def status(self):
                return dict(enabled=True,status='echo',distance_mm=self.distance,age_ms=0)
        self.sensor=Sensor();self.gait.range_sensor=self.sensor
        self.gait.start(path_clear=True,continuous=True,steering=self.config('a',.30),range_guard=dict(version=1,mount='body_forward',stop_mm=300))
        self.advance_until(lambda:self.gait.index>=self.gait.preparation_steps+2)

    def update(self, pattern='b',fraction=.12):
        return self.gait.update_range_steering(self.gait.run_id,self.now-self.gait.started,dict(pattern=pattern,fraction=fraction))

    def test_live_change_at_supported_boundary_without_pause(self):
        self.start();run=self.gait.run_id;before=list(self.board.writes)
        ack=self.update();self.assertTrue(ack['range_steering_pending'])
        self.assertEqual(before,self.board.writes,'receipt must not move PWM mid stride')
        self.assertEqual(self.gait.steering.pattern,'a')
        self.advance_until(lambda:self.gait.steering_cycle==1)
        self.assertEqual(self.gait.steering.pattern,'b');self.assertEqual(self.gait.steering.fraction,.12)
        self.assertEqual(self.channels.current[7],1524)
        self.assertTrue(all(self.channels.current[c]==1550 for c in (1,2,3,5)))
        self.assertTrue(self.gait.running);self.assertFalse(self.gait.waiting_for_vision);self.assertEqual(self.gait.run_id,run)
        self.tick();self.update('a',.32)
        self.advance_until(lambda:self.gait.steering_cycle==2)
        self.assertEqual(self.gait.steering.pattern,'a');self.assertEqual(self.gait.steering.fraction,.32)
        self.assertFalse(self.gait.waiting_for_vision)

    def test_expiry_returns_to_initial_trim_without_stopping(self):
        self.start();self.update();self.advance_until(lambda:self.gait.steering.fraction==.12)
        self.tick(400)
        self.assertTrue(self.gait.running);self.assertEqual(self.gait.steering.fraction,.30);self.assertEqual(self.gait.steering.pattern,'a')
        self.assertIsNone(self.gait.range_steering_until)

    def test_expired_boundary_update_never_applies(self):
        self.start();self.update();self.now+=2500;self.gait.keepalive(self.gait.run_id)
        self.advance_until(lambda:self.gait.steering_cycle==1)
        self.assertEqual(self.gait.steering.fraction,.30)

    def test_invalid_stale_duplicate_or_wrong_run_cannot_mutate(self):
        self.start();offset=self.now-self.gait.started
        for run,stamp,update in [(999,offset,dict(pattern='b',fraction=.12)),(True,offset,dict(pattern='b',fraction=.12)),(self.gait.run_id,offset,dict(pattern='b',fraction=.33)),(self.gait.run_id,offset+1,dict(pattern='b',fraction=.12)),(self.gait.run_id,True,dict(pattern='b',fraction=.12))]:
            with self.assertRaises(ValueError):self.gait.update_range_steering(run,stamp,update)
            self.assertIsNone(self.gait.range_steering_pending)
        self.update()
        with self.assertRaisesRegex(ValueError,'stale'):self.update()

    def test_range_stop_and_owner_stop_discard_updates(self):
        for sensor_stop in (True,False):
            self.start();self.update()
            if sensor_stop:self.sensor.distance=250;self.gait.supervise_range()
            else:self.gait.cancel(release=False)
            self.assertFalse(self.gait.running);self.assertIsNone(self.gait.range_steering_pending)
            before=list(self.board.writes);self.tick(300);self.assertEqual(self.board.writes,before)
            with self.assertRaises(ValueError):self.update()

if __name__=='__main__':unittest.main()
