
_core_prev = _build_core
def _build_core(contours):
    paths = _core_prev([( [(n[0], n[1], n[2].replace('g', ''), *n[3:]) for n in nodes], h) for nodes, h in contours])
    for pi, (nodes, h) in enumerate(contours):
        cmds = paths[pi]; n = len(nodes)
        for i, nd in enumerate(nodes):
            if nd[2] == 'Cg':
                a = np.array(cmds[i][-2:], float); b = np.array(cmds[(i+1) if i + 1 < n else n][-2:], float)
                vias = [np.array(v, float) for v in nd[3]]
                p1, p2 = fit_bezier(vias, a, b)
                cmds[i+1] = ['C', *p1, *p2, *b]
    return paths
