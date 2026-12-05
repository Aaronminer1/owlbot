import ast, unittest
from pathlib import Path
from types import SimpleNamespace

class FrameReaderTests(unittest.TestCase):
    def reader(self):
        source=(Path(__file__).resolve().parents[1]/'firmware/pico/main.py').read_text()
        cls=next(n for n in ast.parse(source).body if isinstance(n,ast.ClassDef) and n.name=='FrameReader')
        env=dict(LINK_DIAG={},MAX_FRAME_BYTES=4096,time=SimpleNamespace(ticks_ms=lambda:100))
        exec(compile(ast.Module(body=[cls],type_ignores=[]),'FrameReader','exec'),env)
        return env['FrameReader']()

    def test_split_records_yield_without_losing_frame(self):
        reader=self.reader();wire=bytearray()
        stream=SimpleNamespace(read=lambda n:bytes([wire.pop(0)]))
        poll=SimpleNamespace(poll=lambda ms:bool(wire))
        wire.extend(b'\x81\x05he');self.assertIsNone(reader.read_ready(stream,poll))
        self.assertIsNotNone(reader.started)
        self.assertIsNone(reader.read_ready(stream,poll))
        wire.extend(b'llo');self.assertEqual(reader.read_ready(stream,poll),(1,b'hello'))
        self.assertIsNone(reader.started)

    def test_large_frame_yields_between_bounded_slices(self):
        reader=self.reader();wire=bytearray(b'\x81\x7e\x01\x00'+b'x'*256)
        stream=SimpleNamespace(read=lambda n:bytes([wire.pop(0)]));poll=SimpleNamespace(poll=lambda ms:bool(wire))
        self.assertIsNone(reader.read_ready(stream,poll));self.assertEqual(len(wire),132)
        self.assertIsNone(reader.read_ready(stream,poll));self.assertEqual(reader.read_ready(stream,poll),(1,b'x'*256))

    def test_invalid_header_and_closed_stream(self):
        for header in [b'\x01\x00',b'\x89\x7e',b'\xc1\x00',b'\x81\x7e\x20\x00']:
            reader=self.reader();wire=bytearray(header)
            with self.assertRaises(OSError):reader.read_ready(SimpleNamespace(read=lambda n:bytes([wire.pop(0)])),SimpleNamespace(poll=lambda ms:bool(wire)))
        with self.assertRaises(OSError):self.reader().read_ready(SimpleNamespace(read=lambda n:b''),SimpleNamespace(poll=lambda ms:True))

if __name__=='__main__':unittest.main()
