"""Original deterministic test audio; no samples, libraries of voices or music."""
import math
from pathlib import Path
import random
import struct
import subprocess
import tempfile
import wave

root = Path(__file__).resolve().parent.parent / 'tests' / 'fixtures'
sample_rate = 22050
rng = random.Random(17)

def encode(name, samples):
    with tempfile.TemporaryDirectory() as temp:
        raw = Path(temp) / 'audio.wav'
        with wave.open(str(raw), 'wb') as output:
            output.setparams((1, 2, sample_rate, 0, 'NONE', 'not compressed'))
            output.writeframes(b''.join(struct.pack('<h', max(-32767, min(32767, int(value * 32767)))) for value in samples))
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(raw), '-codec:a', 'libmp3lame', '-b:a', '64k', str(root / f'{name}.mp3')], check=True)

encode('silence', [0.0] * (sample_rate * 2))
# Two identical original three-note phrases, with a full second of separation.
# No lexical content: the expected speech transcript is empty.
notes = (261.6256, 329.6276, 391.9954)
def melody(t):
    local = t % 3
    if local >= 1.8:
        return 0
    note_index = min(len(notes) - 1, int(local / 0.6))
    note_time = local % 0.6
    envelope = min(1, note_time / 0.025, (0.6 - note_time) / 0.1)
    frequency = notes[note_index]
    return 0.2 * envelope * (math.sin(2 * math.pi * frequency * t) + 0.25 * math.sin(4 * math.pi * frequency * t))
encode('repeated-phrase', [melody(i / sample_rate) for i in range(sample_rate * 6)])
# Low-level formant-like bursts in seeded noise: deliberately no recoverable words.
encode('ambiguous', [(0.007 * rng.uniform(-1, 1) + (0.008 * math.sin(2 * math.pi * 190 * i / sample_rate) if int(i / sample_rate * 5) % 2 == 0 else 0)) for i in range(sample_rate * 3)])
