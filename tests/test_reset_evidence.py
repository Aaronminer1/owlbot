"""Read hardware reset evidence without writing registers or assuming brownout."""
import ast
from pathlib import Path
from types import SimpleNamespace
import unittest

SOURCE=(Path(__file__).resolve().parents[1]/'firmware/pico/main.py').read_text()
FN=next(n for n in ast.parse(SOURCE).body if isinstance(n,ast.FunctionDef) and n.name=='read_reset_evidence')

class ReadOnlyRegisters:
    def __init__(self):self.reads=[]
    def __getitem__(self,address):
        self.reads.append(address)
        return {0x4010002c:0x10000,0x400d8008:0}[address]
    def __setitem__(self,*args):raise AssertionError('must never write hardware registers')

class ResetEvidenceTests(unittest.TestCase):
    def read(self,model,registers):
        env={'os':SimpleNamespace(uname=lambda:SimpleNamespace(machine=model)),
             'machine':SimpleNamespace(reset_cause=lambda:1,mem32=registers)}
        exec(compile(ast.Module(body=[FN],type_ignores=[]),'reset evidence','exec'),env)
        return env['read_reset_evidence']()
    def test_reads_rp2350_latches_without_claiming_supply_measurement(self):
        registers=ReadOnlyRegisters()
        self.assertEqual(self.read('Pico 2 W with RP2350',registers),
            {'machine_reset_cause':1,'rp2350_chip_reset':0x10000,'watchdog_reason':0})
        self.assertEqual(registers.reads,[0x4010002c,0x400d8008])
    def test_other_boards_do_not_use_rp2350_registers(self):
        registers=ReadOnlyRegisters()
        self.assertEqual(self.read('Pico W with RP2040',registers),{'machine_reset_cause':1})
        self.assertEqual(registers.reads,[])
    def test_register_unavailable_does_not_break_boot(self):
        self.assertEqual(self.read('RP2350',{}),{'machine_reset_cause':1,'registers_unavailable':True})
