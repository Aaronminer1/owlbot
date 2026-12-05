import unittest
from pathlib import Path
import test_named_gait as fixtures


class RangeWalkTests(unittest.TestCase):
    bound = fixtures.NamedWalkTests.bound
    tearDown = fixtures.NamedWalkTests.tearDown
    def setUp(self):
        fixtures.NamedWalkTests.setUp(self)
        class Sensor:
            distance, state, age, enabled = 1000, 'echo', 0, True
            def status(self):
                return dict(enabled=self.enabled, status=self.state, distance_mm=self.distance, age_ms=self.age)
        self.sensor = Sensor()
        self.gait.range_sensor = self.sensor
        self.guard = dict(version=1, mount='body_forward', stop_mm=300, front_offset_mm=50)
        self.plan.update(speed_us_s=1600, paired_feet=True, settle_ms=5, cycles=3)
        self.gait.save(self.plan)

    def start_range(self, **kw):
        return self.gait.start(path_clear=True, range_guard=self.guard, **kw)

    def tick_range(self, n):
        for _ in range(n):
            self.now += 20
            if self.gait.running and self.gait.continuous and self.now % 500 == 0:
                self.gait.keepalive(self.gait.run_id)
            self.gait.supervise_range()
            self.channels.step()
            self.gait.step()

    def test_range_continuous_without_camera_grants(self):
        self.start_range(continuous=True)
        self.tick_range(1800)
        self.assertTrue(self.gait.running)
        self.assertGreater(self.gait.status()['completed_cycles'], 20)
        self.assertFalse(self.gait.waiting_for_vision)

    def test_range_obstacle_cancels_queued_motion_and_latches(self):
        self.start_range(continuous=True)
        self.tick_range(20)
        self.sensor.distance = 350
        before = len(self.board.writes)
        self.gait.supervise_range(); self.channels.step(); self.gait.step()
        self.assertFalse(self.gait.running)
        self.assertEqual(self.gait.error, 'range_obstacle')
        self.assertEqual(len(self.board.writes), before)
        self.assertFalse(self.channels.queue)
        self.assertIsNone(self.channels.active)
        self.assertTrue(self.channels.owning)
        self.sensor.distance = 1000
        self.tick_range(30)
        self.assertFalse(self.gait.running)

    def test_range_invalid_samples_stop(self):
        for state, age, distance in [('no_echo',0,None), ('echo_timeout',0,None), ('echo_stuck_high',0,None), ('echo',501,1000), ('echo',-1,1000), ('echo',0,True)]:
            self.sensor.state, self.sensor.age, self.sensor.distance = 'echo', 0, 1000
            self.start_range(); self.tick_range(3)
            self.sensor.state, self.sensor.age, self.sensor.distance = state, age, distance
            self.gait.supervise_range()
            self.assertFalse(self.gait.running)
            self.assertEqual(self.gait.error, 'range_unavailable')

    def test_range_hysteresis_and_configuration(self):
        self.sensor.distance = 450
        with self.assertRaisesRegex(ValueError, 'range_obstacle'): self.start_range()
        self.sensor.distance = 451
        self.start_range(); self.gait.cancel(release=False)
        for change in [dict(mount='head'), dict(version=True), dict(stop_mm=True), dict(stop_mm=99), dict(front_offset_mm=501)]:
            with self.assertRaises(ValueError): self.gait.start(path_clear=True, range_guard=dict(self.guard, **change))
        with self.assertRaises(ValueError): self.start_range(direction='backward')
        with self.assertRaises(ValueError): self.start_range(bench=True)

    def test_range_rejects_camera_override(self):
        self.start_range(continuous=True)
        with self.assertRaisesRegex(ValueError, 'does_not_accept'): self.gait.preview_next_cycle(self.gait.run_id,1,True,0)
        with self.assertRaisesRegex(ValueError, 'does_not_accept'): self.gait.continue_after_vision(self.gait.run_id,0,True)

    def test_range_lease_and_stop(self):
        self.start_range(continuous=True)
        self.now += 3001; self.gait.step()
        self.assertFalse(self.gait.running)
        self.assertEqual(self.gait.error, 'walking_supervisor_timed_out')
        self.start_range(continuous=True); self.gait.cancel(release=False); self.tick_range(50)
        self.assertFalse(self.gait.running)

    def test_range_bounded_completion(self):
        self.start_range(cycles=3); self.tick_range(500)
        self.assertFalse(self.gait.running)
        self.assertEqual(self.gait.status()['completed_cycles'],3)
        self.assertIsNone(self.gait.error)

    def test_existing_owner_mode_remains_distinct(self):
        self.gait.start(owner_controlled=True,cycles=3)
        for _ in range(500):
            self.now+=20
            if self.gait.running:self.gait.keepalive(self.gait.run_id)
            self.channels.step();self.gait.step()
        self.assertFalse(self.gait.running)
        self.assertEqual(self.gait.status()['completed_cycles'],3)
        self.assertFalse(self.channels.owning)
        with self.assertRaisesRegex(ValueError,'owner_walk_requires'):
            self.start_range(owner_controlled=True,cycles=3)

    def test_range_tick_before_pwm(self):
        source=(Path(__file__).resolve().parents[1]/'firmware/pico/main.py').read_text()
        self.assertIn('sonar.step()\n        named_walk.supervise_range()\n        channels.step()',source)
