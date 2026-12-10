
_TJ = json.load(open(SPD + '/traced.json'))
_kf = 2752/2576.0; _sm = 6.07/((2360 - 290)*_kf); _cx, _cy = 1325*_kf, 790*_kf
TRACE = np.concatenate([np.array([(x/_sm + _cx, -y/_sm + _cy) for x, y in l['pts']]) for l in _TJ['loops']])
# densify the trace polyline points for nearest lookups
def _dense(loops):
    out = []
    for l in loops:
        P_ = np.array([(x/_sm + _cx, -y/_sm + _cy) for x, y in l['pts']])
        for a, b in zip(P_, np.roll(P_, -1, 0)):
            n = max(1, int(np.hypot(*(b - a))))
            for t in np.linspace(0, 1, n, endpoint=False): out.append(a + (b - a)*t)
    return np.array(out)
TRACE = _dense(_TJ['loops'])
def snap(nodes, rad=28):
    out = []
    for nd in nodes:
        def s(p):
            d = np.hypot(*(TRACE - np.array(p)).T); k = np.argmin(d)
            return tuple(TRACE[k]) if d[k] < rad else tuple(p)
        x, y = s(nd[:2])
        vias = [s(v) for v in (nd[3] if len(nd) > 3 else [])]
        out.append((x, y, nd[2], vias))
    return out
