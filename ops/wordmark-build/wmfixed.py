
_build_orig = build
def build(contours):
    # 'F' nodes: vertex fixed at the guide; sides of type 'Lf' use the guide line as is
    paths = _build_orig([([(n[0], n[1], n[2][0], *n[3:]) for n in nodes], h) for nodes, h in contours])
    for pi, (nodes, h) in enumerate(contours):
        cmds = paths[pi]
        for i, nd in enumerate(nodes):
            if nd[2].endswith('f'):
                a = nodes[i]; b = nodes[(i+1) % len(nodes)]
                ci, cj = i, (i+1) % len(nodes)
                cmds[ci][-2:] = [a[0], a[1]]
                if cj == 0: cmds[0][-2:] = [b[0], b[1]]; cmds[len(nodes)][-2:] = [b[0], b[1]]
                else: cmds[cj][-2:] = [b[0], b[1]]
    return paths
