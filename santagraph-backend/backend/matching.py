"""Minimum changed recipients, with random tie order. No native dependencies."""
from secrets import SystemRandom


def solve(ids, blocked, old=None):
    old = old or {}
    rows, cols = list(ids), list(ids)
    n = len(rows)
    if n < 2:
        return None
    rng = SystemRandom()
    rng.shuffle(rows)
    rng.shuffle(cols)
    forbidden = n + 1  # dominates the entire cost of any valid assignment
    cost = [[forbidden if a == b or (a, b) in blocked else int(old.get(a) != b)
             for b in cols] for a in rows]

    # Hungarian shortest augmenting path algorithm. Column zero is a sentinel.
    u, v, owner, prev = ([0] * (n + 1) for _ in range(4))
    for i in range(1, n + 1):
        owner[0] = i
        j = 0
        best = [float('inf')] * (n + 1)
        seen = [False] * (n + 1)
        while owner[j]:
            seen[j] = True
            r = owner[j]
            delta = float('inf')
            for k in range(1, n + 1):
                if seen[k]:
                    continue
                d = cost[r - 1][k - 1] - u[r] - v[k]
                if d < best[k]:
                    best[k], prev[k] = d, j
                if best[k] < delta:
                    delta, nxt = best[k], k
            for k in range(n + 1):
                if seen[k]:
                    u[owner[k]] += delta
                    v[k] -= delta
                else:
                    best[k] -= delta
            j = nxt
        while j:
            owner[j] = owner[prev[j]]
            j = prev[j]
    if any(cost[owner[k]-1][k-1] == forbidden for k in range(1, n+1)):
        return None
    return {rows[owner[k]-1]: cols[k-1] for k in range(1, n+1)}


def repair(old, removed, blocked):
    remaining = {a:b for a,b in old.items() if a != removed}
    giver = next(a for a,b in remaining.items() if b == removed)
    recipient = old[removed]
    if giver != recipient and (giver, recipient) not in blocked:
        remaining[giver] = recipient
        return remaining
    return solve(remaining, blocked, old)
