
def snap(nodes, rad=28, skip=()):
    out = []
    for i, nd in enumerate(nodes):
        def s(p):
            if i in skip: return tuple(p)
            d = np.hypot(*(TRACE - np.array(p)).T); k = np.argmin(d)
            return tuple(TRACE[k]) if d[k] < rad else tuple(p)
        out.append((*s(nd[:2]), nd[2], [s(v) for v in (nd[3] if len(nd) > 3 else [])]))
    return out
