
def stone_edge_in2(p_out, d_in, length=160):
    # walking inward from the background: the slab starts at the first brightness rise (its chisel lip, often
    # lit orange by the glow) that is followed by grey stone within 22 px; a rise followed by long gold = letter.
    S = _stone_score(); ts = np.arange(0, length, 0.5)
    q = p_out[None, :] + ts[:, None]*d_in[None, :]
    l = lum_at(q[:, 0], q[:, 1]); s = _bil(S, q[:, 0], q[:, 1])
    if s[0] > 0.5: return None
    for k in range(20, len(ts) - 50):
        bg = l[k-20:k].min()
        if l[k] - bg < 0.08 and s[k] < 0.5: continue
        # rise found at k: grey stone must follow within 22 px
        if not (s[k:k+44] >= 0.5).any(): return None
        pk = k + int(np.argmax(l[k:k+16])); half = bg + 0.5*(l[pk] - bg)
        if s[k] >= 0.5 and l[k] - bg < 0.08: half = None
        j = k
        if half is not None:
            j = k - 6 + int(np.argmax(l[k-6:pk+1] >= half))
        return q[j]
    return None
