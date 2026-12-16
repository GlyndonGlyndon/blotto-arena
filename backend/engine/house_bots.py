import random
from typing import Any


def uniform_bot(state: dict[str, Any], memory: dict[str, Any]) -> list[int]:
    """Splits 100 troops evenly [20, 20, 20, 20, 20] every round."""
    return [20, 20, 20, 20, 20]


def proportional_bot(state: dict[str, Any], memory: dict[str, Any]) -> list[int]:
    """Allocates troops matching castle weights [10, 15, 20, 25, 30]."""
    return [10, 15, 20, 25, 30]


def top_three_rush_bot(state: dict[str, Any], memory: dict[str, Any]) -> list[int]:
    """Abandons castles 10 & 15 to overwhelm 20, 25, 30 (75 pts total)."""
    return [0, 0, 33, 33, 34]


def counter_adaptive_bot(state: dict[str, Any], memory: dict[str, Any]) -> list[int]:
    """
    Tracks opponent's empirical average per castle across rounds
    and deploys just enough (+2 troops) on the highest-value castles it can beat.
    """
    opp_history = state["opp_history"]
    if not opp_history:
        return [10, 15, 20, 25, 30]

    num_rounds = len(opp_history)
    avg_opp = [
        sum(round_moves[i] for round_moves in opp_history) / num_rounds
        for i in range(5)
    ]

    # Target highest-value castles first: index 4 (30 pts) down to index 0 (10 pts)
    castle_order = [4, 3, 2, 1, 0]
    allocation = [0, 0, 0, 0, 0]
    remaining = 100

    for idx in castle_order:
        needed = int(avg_opp[idx]) + 2
        if remaining >= needed:
            allocation[idx] = needed
            remaining -= needed

    if remaining > 0:
        allocation[random.randint(0, 4)] += remaining

    return allocation


def grand_marshal_bot(state: dict[str, Any], memory: dict[str, Any]) -> list[int]:
    """The arena's final commander. Its doctrine is classified."""
    # ------------------------------------------------------------------------------------
    # Field notes for anyone reverse-engineering this bot (the UI shows only the docstring).
    #
    # Everything lives inside this one function: house bots are shipped to the sandbox via
    # inspect.getsource(), so module-level helpers would not come along.
    #
    # 1. EXPERTS. Every round, a panel of "experts" each proposes a move. Most experts are
    #    a predictor (a guess at the opponent's next move) followed by an exact best
    #    response to that guess. Predictors: repeat-last, recent average, sequence/cycle
    #    matching, nearest-neighbour reaction to our own last move, and explicit hypotheses
    #    for common "outbid the opponent" bots. Each one also gets a second-order twin that
    #    assumes the opponent anticipates that expert and counters it.
    # 2. VIRTUAL SCORING. After the opponent's move is revealed, every expert is credited
    #    with the margin its proposal *would* have earned (exponentially decayed), so the
    #    panel adapts quickly when an opponent switches styles.
    # 3. SELECTION. Pick an expert by softmax over those scores, so there's randomness even
    #    when one expert dominates. Every best response also spreads its spare troops at
    #    random, so copying this code doesn't reveal the exact move.
    # 4. SAFETY NET. Each round we either follow the panel or play an equilibrium mix (each
    #    citadel's troops ~ uniform on [0, 2 x value], which no opponent can expect to beat
    #    by more than ~1 point per round). The panel is judged on its REAL results in the
    #    rounds we followed it, because an opponent who copies this code can counter
    #    whichever expert we follow. It has to beat the equilibrium's score by a clear
    #    margin (a bigger one once our lead is safe) to earn the move. An old verdict fades
    #    so the panel gets re-tested later.
    # 5. ENDGAME. Matches are a fixed 100 rounds, so when we're behind late, selection
    #    turns greedy (always pick the best-scoring expert).
    # ------------------------------------------------------------------------------------
    import math

    values = [10, 15, 20, 25, 30]
    total_rounds = 100
    decay = 0.8
    temperature = 20.0

    round_num = state["round_num"]
    mine = state["my_history"]
    theirs = state["opp_history"]

    masks = memory.get("masks")
    if masks is None:
        masks = []
        for m in range(32):
            idx = [i for i in range(5) if m >> i & 1]
            masks.append((idx, sum(values[i] for i in idx)))
        memory["masks"] = masks

    def margin(a, b):
        total = 0
        for x, y, v in zip(a, b, values):
            if x > y:
                total += v
            elif y > x:
                total -= v
        return total

    def spread(move, budget, targets, jitter):
        """Adds `budget` spare troops across `targets`, weighted by value (randomized if jitter)."""
        if budget <= 0:
            return move
        if not targets:
            targets = [4, 3, 2, 1, 0]
        weights = [values[i] * ((0.25 + random.random()) if jitter else 1.0) for i in targets]
        wsum = sum(weights)
        given = 0
        for i, w in zip(targets, weights):
            add = int(budget * w / wsum)
            move[i] += add
            given += add
        left = budget - given
        while left > 0:
            i = targets[random.randrange(len(targets))] if jitter else targets[-1]
            move[i] += 1
            left -= 1
        return move

    def best_response(pred, jitter=True):
        """Exact best response to a predicted move: the most valuable affordable set of citadels."""
        need = [int(x) + 1 for x in pred]
        best_val = -1
        best_cost = 0
        best = []
        for idx, val in masks:
            cost = 0
            for i in idx:
                cost += need[i]
            if cost > 100:
                continue
            if val > best_val or (val == best_val and cost < best_cost):
                best_val, best_cost, best = val, cost, [idx]
            elif val == best_val and cost == best_cost:
                best.append(idx)
        idx = best[random.randrange(len(best))] if jitter else best[0]
        move = [0, 0, 0, 0, 0]
        for i in idx:
            move[i] = need[i]
        return spread(move, 100 - best_cost, idx, jitter)

    def equilibrium():
        """Equilibrium draw: troops on citadel i ~ uniform[0, 2 * value_i], always summing to 100.

        The angles describe a closed pentagon with sides 10/15/20/25/30. Projecting its sides onto a
        uniformly random 3-D direction gives uniform marginals (Archimedes' hat-box theorem), and the
        projections cancel, so the total is exactly 100. Exploitable by < 1 point per round.
        """
        angles = [0.0, 3.6432, 4.1181, 2.2331, 0.136]
        z = 2 * random.random() - 1
        theta = 2 * math.pi * random.random()
        radius = math.sqrt(1 - z * z)
        exact = [v + v * radius * math.cos(a - theta) for v, a in zip(values, angles)]
        move = [int(x) for x in exact]
        frac = [x - int(x) for x in exact]
        for _ in range(100 - sum(move)):
            pick = random.random() * sum(frac)
            for i in range(5):
                pick -= frac[i]
                if pick <= 0 or i == 4:
                    move[i] += 1
                    frac[i] = 0.0
                    break
        return move

    def greedy_outbid(target, inc):
        """What a typical 'outbid them by `inc`, most valuable first' bot plays against `target`."""
        move = [0, 0, 0, 0, 0]
        budget = 100
        for i in (4, 3, 2, 1, 0):
            need = int(target[i]) + inc
            if need <= budget:
                move[i] = need
                budget -= need
        move[4] += budget
        return move

    def column_mean(rows):
        n = len(rows)
        return [sum(r[i] for r in rows) / n for i in range(5)]

    def l1(a, b):
        return sum(abs(x - y) for x, y in zip(a, b))

    # --- 2. Credit every expert with what its last proposal would have scored. ---
    scores = memory.setdefault("scores", {})
    if theirs:
        opp_last = theirs[-1]
        for name, move in memory.get("proposals", {}).items():
            scores[name] = decay * scores.get(name, 0.0) + margin(move, opp_last)

    # --- 1. Gather predictions of the opponent's next move. ---
    predictions = {}
    n = len(theirs)
    if n >= 1:
        predictions["last"] = theirs[-1]
        predictions["avg"] = column_mean(theirs[-20:])
        predictions["react1"] = greedy_outbid(mine[-1], 1)
        predictions["react_avg"] = greedy_outbid(column_mean(mine), 2)
        predictions["react_br"] = best_response(mine[-1], jitter=False)
    if n >= 2:
        # Nearest neighbour on our previous move: how did they answer something like this before?
        best_t, best_d = 1, None
        best_tj, best_dj = 1, None
        for t in range(1, n):
            d = l1(mine[t - 1], mine[-1])
            if best_d is None or d <= best_d:
                best_t, best_d = t, d
            dj = d + l1(theirs[t - 1], theirs[-1])
            if best_dj is None or dj <= best_dj:
                best_tj, best_dj = t, dj
        predictions["nn_me"] = theirs[best_t]
        predictions["nn_joint"] = theirs[best_tj]
        # Longest repeated suffix of their history: catches cycles and scripted sequences.
        for k in (4, 3, 2, 1):
            if n <= k:
                continue
            suffix = theirs[-k:]
            found = None
            for j in range(n - 1, k - 1, -1):
                if theirs[j - k:j] == suffix:
                    found = theirs[j]
                    break
            if found is not None:
                predictions["seq"] = found
                break

    proposals = {"eq": equilibrium()}
    for name, pred in predictions.items():
        move = best_response(pred)
        proposals[name] = move
        # Second-order twin: assume they anticipate this move and best-respond to it.
        proposals[name + "_2"] = best_response(best_response(move, jitter=False))

    # Fictitious play: the proposal that would have done best against their recent moves.
    if n >= 3:
        window = theirs[-25:]
        weights = [0.93 ** (len(window) - 1 - t) for t in range(len(window))]
        pool = list(proposals.values()) + [best_response(m) for m in theirs[-8:]]
        best_move, best_score = None, None
        for cand in pool:
            s = 0.0
            for w, opp in zip(weights, window):
                s += w * margin(cand, opp)
            if best_score is None or s > best_score:
                best_move, best_score = cand, s
        proposals["fp"] = list(best_move)
        proposals["fp_2"] = best_response(best_response(best_move, jitter=False))

    memory["proposals"] = proposals

    # --- 4. Panel or equilibrium? Judge the panel on its REAL results: an opponent that has
    # copied this code can counter whichever expert we follow, so the virtual scores alone
    # would never notice. The equilibrium's virtual score is honest, since its draws are random.
    for key in ("panel_sum", "panel_weight", "panel_plays", "eq_sum", "eq_weight"):
        memory.setdefault(key, 0.0)
    if mine and memory.get("arm") == "panel":
        memory["panel_sum"] = 0.85 * memory["panel_sum"] + margin(mine[-1], theirs[-1])
        memory["panel_weight"] = 0.85 * memory["panel_weight"] + 1.0
        memory["panel_plays"] += 1
    if theirs:
        memory["eq_sum"] = 0.85 * memory["eq_sum"] + margin(memory["eq_prev"], theirs[-1])
        memory["eq_weight"] = 0.85 * memory["eq_weight"] + 1.0
    memory["eq_prev"] = proposals["eq"]
    panel_mean = memory["panel_sum"] / max(memory["panel_weight"], 1e-9)
    eq_mean = memory["eq_sum"] / max(memory["eq_weight"], 1e-9)
    if mine and memory.get("arm") == "eq":
        # An old verdict on the panel fades toward the equilibrium's, so it gets re-tested later:
        # the opponent may have changed, or our predictors may have needed more history.
        panel_mean = eq_mean + 0.93 * (panel_mean - eq_mean)
        memory["panel_sum"] = panel_mean * memory["panel_weight"]

    remaining = max(total_rounds - round_num, 1)  # the API allows longer matches; never forfeit
    lead = state["my_score"] - state["opp_score"]
    late_and_behind = lead < 0 and remaining <= 15
    # The panel must clearly beat the equilibrium to earn the move, since any predictability can be
    # read. With a lead that's safe for the rounds left, demand a much bigger edge before risking it.
    required_edge = 20 if lead > 120 * math.sqrt(remaining) else 6

    if round_num == 0:
        use_panel = False
    elif memory["panel_plays"] < 3:
        use_panel = True  # the panel needs a few real results before it can be judged
    elif late_and_behind:
        use_panel = panel_mean > eq_mean
    else:
        p_panel = 1 / (1 + math.exp(-(panel_mean - eq_mean - required_edge) / 3))
        use_panel = random.random() < min(0.98, max(0.02, p_panel))
    memory["arm"] = "panel" if use_panel else "eq"
    if not use_panel:
        return list(proposals["eq"])

    # --- 3/5. Follow an expert: softmax normally, greedy when we're behind late. ---
    names = list(proposals)
    top = max(scores.get(name, 0.0) for name in names)
    if late_and_behind:
        choices = [name for name in names if scores.get(name, 0.0) == top]
        return list(proposals[choices[random.randrange(len(choices))]])

    weights = [math.exp((scores.get(name, 0.0) - top) / temperature) for name in names]
    pick = random.random() * sum(weights)
    for name, w in zip(names, weights):
        pick -= w
        if pick <= 0:
            return list(proposals[name])
    return list(proposals[names[-1]])


HOUSE_BOTS = {
    "UniformBot": uniform_bot,
    "ProportionalBot": proportional_bot,
    "TopThreeRushBot": top_three_rush_bot,
    "CounterAdaptiveBot": counter_adaptive_bot,
    "GrandMarshalBot": grand_marshal_bot,
}
