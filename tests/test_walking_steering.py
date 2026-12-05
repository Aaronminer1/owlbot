import json
import unittest
from test_named_gait import NamedWalkTests
import named_gait


class WalkingSteeringTests(unittest.TestCase):
    setUpBase = NamedWalkTests.setUp
    tearDown = NamedWalkTests.tearDown
    bound = NamedWalkTests.bound
    tick = NamedWalkTests.tick

    def setUp(self):
        self.setUpBase()
        named_gait.time.ticks_add=lambda a,b:a+b
        c=self.channels.channels[7].copy();c['locked']=False;self.channels.configure(c)
        c.update(name='Turn',enabled=True,calibrated=True,a_name='Closed',b_name='Open',a_us=1524,b_us=1103,center_us=1314)
        self.channels.configure(c)
        self.binding={k:c[k] for k in ('name','a_name','b_name','a_us','b_us','center_us')}
        slide=self.channels.channels[6].copy();slide.update(a_us=1957,b_us=1065,center_us=1511);self.channels.configure(slide)
        self.plan.update(paired_feet=True,speed_us_s=1600,lift_percent=60,cycles=2,
                         steps=[self.bound(ch,p) for ch,p in self.order])
        self.gait.save(self.plan)
        self.calls=[]
        original=self.channels.move
        def record(targets,**kwargs):
            self.calls.append((targets,kwargs,dict(self.channels.current)))
            return original(targets,**kwargs)
        self.channels.move=record

    def config(self,pattern='a',fraction=.12):
        return dict(channel=7,binding=self.binding,pattern=pattern,fraction=fraction)

    def advance_until(self,predicate,limit=1500):
        for _ in range(limit):
            if predicate():return
            self.tick()
        self.fail('condition not reached: '+str(self.gait.status()))

    def test_both_patterns_steer_only_with_lifted_diagonal_and_close_at_boundary(self):
        for pattern,first,second in [('a',[5,2],[1,3]),('b',[1,3],[5,2])]:
            self.calls=[]
            saved=json.dumps(self.channels.channels)
            self.gait.start(path_clear=True,cycles=1,steering=self.config(pattern,.32))
            self.advance_until(lambda:not self.gait.running)
            self.assertIsNone(self.gait.error)
            body=[(targets,kw,pose) for targets,kw,pose in self.calls if len(targets)==2 and any(t['channel']==7 for t in targets)]
            self.assertEqual(len(body),2,'turn shares slide phases; no extra stop/turn phase')
            for (targets,kw,pose),lifted,grounded in [(body[0],first,second),(body[1],second,first)]:
                self.assertTrue(kw['synchronized']);self.assertTrue(kw['parallel'])
                self.assertTrue(all(pose[ch]==1490 for ch in lifted))
                self.assertTrue(all(pose[ch]==1550 for ch in grounded))
                self.assertEqual(kw['speed_limits'],{7:600})
            self.assertEqual(body[0][0][1]['pulse_us'],1389)
            self.assertEqual(body[1][0][1]['pulse_us'],1524)
            self.assertEqual(self.channels.current[7],1524)
            self.assertTrue(all(self.channels.current[ch]==1550 for ch in first+second))
            self.assertEqual(saved,json.dumps(self.channels.channels))
            self.assertEqual(self.gait.status()['completed_cycles'],1)

    def test_range_walk_keeps_fixed_trim_across_cycles(self):
        class Sensor:
            def status(self):
                return dict(enabled=True,status='echo',distance_mm=1000,age_ms=0)
        self.gait.range_sensor=Sensor()
        self.gait.start(path_clear=True,cycles=3,steering=self.config('a',.30),
                        range_guard=dict(version=1,mount='body_forward',stop_mm=300))
        self.advance_until(lambda:not self.gait.running)
        self.assertEqual(self.gait.status()['completed_cycles'],3)
        self.assertEqual(self.gait.steering.fraction,.30)
        strokes=[targets for targets,kw,pose in self.calls if len(targets)==2 and any(t['channel']==7 for t in targets)]
        self.assertEqual(len(strokes),6)
        self.assertEqual(strokes[0],strokes[2])
        self.assertEqual(strokes[2],strokes[4])

    def test_new_direction_latches_at_next_approved_boundary(self):
        self.gait.start(path_clear=True,steering=self.config('a'))
        self.advance_until(lambda:self.gait.index>=self.gait.preparation_steps+7)
        self.gait.preview_next_cycle(self.gait.run_id,1,True,self.now-self.gait.started,{'pattern':'b','fraction':.16})
        self.assertEqual(self.gait.steering.pattern,'a')
        self.advance_until(lambda:self.gait.steering_cycle==1)
        self.assertEqual(self.gait.steering.pattern,'b')
        self.advance_until(lambda:not self.gait.running)
        self.assertEqual(self.channels.current[7],1524)
        self.assertEqual(self.gait.status()['completed_cycles'],2)

    def test_missing_next_steering_returns_to_straight_not_repeated_turn(self):
        self.gait.start(path_clear=True,steering=self.config('a'))
        self.advance_until(lambda:self.gait.waiting_for_vision)
        self.assertEqual(self.channels.current[7],1524)
        self.gait.preview_next_cycle(self.gait.run_id,1,True,self.now-self.gait.started)
        self.assertEqual(self.gait.steering.fraction,0)
        self.assertEqual(self.gait.steering.pattern,'a','keep phase order when steering becomes neutral')
        self.advance_until(lambda:not self.gait.running)
        self.assertEqual(self.channels.current[7],1524)

    def test_invalid_start_has_no_pwm(self):
        for config in [self.config(fraction=.33),self.config(fraction=True),self.config(fraction=float('nan')),
                       self.config(pattern='left'),dict(self.config(),binding={}),dict(self.config(),channel=6)]:
            with self.assertRaises(ValueError):self.gait.start(path_clear=True,steering=config)
        with self.assertRaises(ValueError):self.gait.start(direction='backward',path_clear=True,steering=self.config())
        with self.assertRaises(ValueError):self.gait.start(bench=True,steering=self.config())
        self.assertEqual(self.board.writes,[])

    def test_bad_preview_never_changes_current_or_approves_next_cycle(self):
        self.gait.start(path_clear=True,steering=self.config())
        for run,clear,offset,steer in [(999,True,0,{'pattern':'b','fraction':.12}),
              (self.gait.run_id,False,0,{'pattern':'b','fraction':.12}),
              (self.gait.run_id,True,0,{'pattern':'b','fraction':.33})]:
            with self.assertRaises(ValueError):self.gait.preview_next_cycle(run,1,clear,offset,steer)
        self.assertEqual(self.gait.approved_cycle,0)
        self.advance_until(lambda:self.gait.waiting_for_vision)
        self.assertEqual(self.channels.current[7],1524)
        self.assertTrue(all(self.channels.current[ch]==1550 for ch in (1,2,3,5)))
        before=len(self.board.writes);self.tick(50);self.assertEqual(len(self.board.writes),before)

    def test_cancel_does_not_replay_or_close_under_unknown_support(self):
        self.gait.start(path_clear=True,steering=self.config())
        self.advance_until(lambda:self.channels.current.get(7,1524)<1510)
        self.gait.cancel(release=False);before=list(self.board.writes);self.tick(100)
        self.assertEqual(self.board.writes,before)
        with self.assertRaises(ValueError):self.gait.preview_next_cycle(self.gait.run_id,1,True,self.now-self.gait.started,self.config())

    def test_synchronized_turn_is_spread_over_slide_and_honors_speed_limit(self):
        self.channels.owning=True;self.channels.current={6:1065,7:1524}
        self.channels.move([dict(channel=6,pulse_us=1957),dict(channel=7,pulse_us=1473)],
                           speed=1600,parallel=True,synchronized=True,speed_limits={7:600})
        self.assertLessEqual(self.channels.parallel_speeds[7],600)
        self.assertAlmostEqual(self.channels.parallel_speeds[6]/892,self.channels.parallel_speeds[7]/51)
        history=[]
        for _ in range(40):
            self.now+=20;self.channels.step();history.append(dict(self.channels.current))
        slide_done=next(i for i,p in enumerate(history) if p[6]==1957)
        turn_done=next(i for i,p in enumerate(history) if p[7]==1473)
        self.assertLessEqual(abs(slide_done-turn_done),1)
        self.assertGreater(turn_done,20,'small turn must not snap closed/open in one tick')


if __name__=='__main__':unittest.main()
