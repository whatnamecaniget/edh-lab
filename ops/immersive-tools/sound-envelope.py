
import sys, subprocess, numpy as np
for f in sys.argv[1:]:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 's16le', '-ac', '1', '-ar', '22050', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768
    hop = 2205
    n = len(x) // hop
    e = np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(axis=1))
    m = e.max() or 1
    on = next((i for i, v in enumerate(e) if v > 0.12 * m), 0)
    off = n - next((i for i, v in enumerate(e[::-1]) if v > 0.12 * m), 0)
    print(f.split('/')[-1], 'len %.1f' % (len(x) / 22050), 'onset %.1f' % (on / 10), 'peak %.1f' % (e.argmax() / 10), 'quiet-after %.1f' % (off / 10), ''.join(' .:-=+*#%@'[min(9, int(v / m * 9.99))] for v in e))
