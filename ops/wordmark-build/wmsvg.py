
import re
def svg_paths(path):
    # returns list of (class, d) for every <path>
    s = open(path, encoding='utf-8').read()
    return re.findall(r'<path class="([^"]+)" d="([^"]+)"', s)
def parse_d(d):
    toks = re.findall(r'[MmLlHhVvCcSsZz]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?', d)
    i = 0; cmd = None; cur = np.zeros(2); start = np.zeros(2); prev_c2 = None; out = []; sub = []
    def num():
        nonlocal i; v = float(toks[i]); i += 1; return v
    while i < len(toks):
        t = toks[i]
        if re.match(r'[A-Za-z]', t): cmd = t; i += 1
        elif cmd is None: raise ValueError('no command')
        if cmd in 'Zz':
            sub.append(['Z']); out.append(sub); sub = []; cur = start.copy(); prev_c2 = None; cmd = None; continue
        rel = cmd.islower(); C = cmd.upper()
        if C == 'M':
            p = np.array([num(), num()]) + (cur if rel else 0)
            if sub: out.append(sub)
            sub = [['M', *p]]; cur = p; start = p.copy(); prev_c2 = None
            cmd = 'l' if rel else 'L'; continue
        if C == 'L': p = np.array([num(), num()]) + (cur if rel else 0); sub.append(['L', *p]); cur = p; prev_c2 = None
        elif C == 'H': x = num() + (cur[0] if rel else 0); p = np.array([x, cur[1]]); sub.append(['L', *p]); cur = p; prev_c2 = None
        elif C == 'V': y = num() + (cur[1] if rel else 0); p = np.array([cur[0], y]); sub.append(['L', *p]); cur = p; prev_c2 = None
        elif C == 'C':
            a = np.array([num(), num()]); b = np.array([num(), num()]); p = np.array([num(), num()])
            if rel: a, b, p = a + cur, b + cur, p + cur
            sub.append(['C', *a, *b, *p]); prev_c2 = b; cur = p
        elif C == 'S':
            b = np.array([num(), num()]); p = np.array([num(), num()])
            if rel: b, p = b + cur, p + cur
            a = 2*cur - prev_c2 if prev_c2 is not None else cur.copy()
            sub.append(['C', *a, *b, *p]); prev_c2 = b; cur = p
    if sub: out.append(sub)
    return [[[c[0]] + [float(v) for v in c[1:]] for c in sp] for sp in out]
def bbox_of(subs):
    P_ = np.vstack([np.array(poly) for sp in subs for poly in flatten(sp, 16)])
    return P_.min(0), P_.max(0)
def xform(subs, s, tx, ty):
    out = []
    for sp in subs:
        o = []
        for c in sp:
            if c[0] == 'Z': o.append(['Z']); continue
            v = c[1:]; o.append([c[0]] + [v[k]*s + (tx if k % 2 == 0 else ty) for k in range(len(v))])
        out.append(o)
    return out
