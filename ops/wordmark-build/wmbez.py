
_fit_bezier_orig = fit_bezier
def fit_bezier(P, p0, p3):
    P = np.array(P, float).reshape(-1, 2)
    if len(P) >= 4: return _fit_bezier_orig(P, p0, p3)
    if len(P) == 0: return p0 + (p3 - p0)/3, p0 + 2*(p3 - p0)/3
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.vstack([p0, P, p3]), axis=0).T))]); t = d[1:-1]/d[-1]
    b0, b1, b2, b3 = (1-t)**3, 3*(1-t)**2*t, 3*(1-t)*t*t, t**3
    R = P - np.outer(b0, p0) - np.outer(b3, p3)
    if len(P) == 1:
        # symmetric handles: p1 = p0 + k*(q - p0) style, solve for a shared point
        c = R[0]/(b1[0] + b2[0]); return p0 + (c - p0)*0.9, p3 + (c - p3)*0.9
    A = np.stack([b1, b2], 1); sol, *_ = np.linalg.lstsq(A, R, rcond=None)
    return sol[0], sol[1]
