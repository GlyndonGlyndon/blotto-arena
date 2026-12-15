// Python source shipped to the Bot Workshop: starter code, example presets and
// Field Manual snippets. Everything here mirrors backend/engine/game.py
// (state keys, CASTLE_VALUES), validator.py (move contract) and sandbox.py
// (import whitelist + restricted builtins). Keep these in sync with the engine.
//
// NOTE: strings are JS template literals — avoid backticks and "${" in Python.

export const STARTER_CODE = `def play_round(state, memory):
    """
    state["round_num"]    int              round index, starting at 0
    state["my_history"]   list[list[int]]  your past moves, oldest first
    state["opp_history"]  list[list[int]]  opponent's past moves ([] in round 0)
    state["my_score"]     int              your total points so far
    state["opp_score"]    int              opponent's total points so far
    memory                dict             starts {}, persists all match, private
    Citadels: [Oval 10, Lagunita 15, Green 20, Hoover 25, Main Quad 30] pts
    Return list[int]: exactly 5 non-negative ints that sum to exactly 100.
    """
    return [0, 0, 33, 33, 34]
`;

export interface BotPreset {
  id: string;
  name: string;
  tagline: string;
  code: string;
}

export const BOT_PRESETS: BotPreset[] = [
  {
    id: "uniform-guard",
    name: "Uniform Guard",
    tagline: "Static baseline: 20 troops on every citadel.",
    code: `def play_round(state, memory):
    # The simplest legal doctrine: spread all 100 troops evenly.
    # Index:  [The Oval, Lake Lagunita, Green Library, Hoover Tower, Main Quad]
    # Points: [   10,         15,            20,            25,          30   ]
    return [20, 20, 20, 20, 20]
`,
  },
  {
    id: "citadel-rush",
    name: "Citadel Rush",
    tagline: "Abandon the cheap citadels, storm Hoover Tower and Main Quad.",
    code: `# Points per citadel: The Oval, Lake Lagunita, Green Library, Hoover Tower, Main Quad
CASTLE_VALUES = [10, 15, 20, 25, 30]


def play_round(state, memory):
    # There are 100 points on the board each round. Hoover Tower (25) and
    # Main Quad (30) alone are worth 55, a majority, so winning just those
    # two takes the round.
    #
    # We give up the three cheaper citadels entirely (0 troops) and pile
    # everything onto the top two. A tied citadel scores 0 for both sides.
    return [0, 0, 0, 48, 52]
`,
  },
  {
    id: "counter-last-round",
    name: "Counter-Last-Round",
    tagline: "Outbid the opponent's previous move by +1 where it's cheapest.",
    code: `# Points per citadel: The Oval, Lake Lagunita, Green Library, Hoover Tower, Main Quad
CASTLE_VALUES = [10, 15, 20, 25, 30]


def play_round(state, memory):
    # Round 0: no intel yet, so open with a value-weighted spread.
    if not state["opp_history"]:
        return [10, 15, 20, 25, 30]

    # The opponent's most recent allocation, e.g. [20, 20, 20, 20, 20].
    last = state["opp_history"][-1]

    # Rank citadels by "points per troop needed to win": value / (their troops + 1).
    # Lightly defended, valuable citadels come first; fortresses sink to the bottom.
    order = sorted(
        range(5),
        key=lambda i: CASTLE_VALUES[i] / (last[i] + 1),
        reverse=True,
    )

    move = [0, 0, 0, 0, 0]
    budget = 100
    for i in order:
        cost = last[i] + 1  # outbid them by exactly one troop
        if cost <= budget:
            move[i] = cost
            budget -= cost
        # Otherwise we can't afford it: sacrifice this citadel (send 0).

    # Dump any leftover troops on our best target so the total is exactly 100.
    move[order[0]] += budget
    return move
`,
  },
  {
    id: "adaptive-strategist",
    name: "Adaptive Strategist",
    tagline: "Tracks opponent averages in memory, counters with randomness.",
    code: `import random

# Points per citadel: The Oval, Lake Lagunita, Green Library, Hoover Tower, Main Quad
CASTLE_VALUES = [10, 15, 20, 25, 30]


def play_round(state, memory):
    # --- 1. Update our intelligence ledger in memory --------------------
    # memory is {} in round 0 and the SAME dict is handed back every round,
    # so mutate it (memory["x"] = ...) rather than reassigning memory itself.
    if "totals" not in memory:
        memory["totals"] = [0, 0, 0, 0, 0]  # opponent troops summed per citadel
        memory["seen"] = 0                  # opponent moves recorded so far

    if state["opp_history"]:
        last = state["opp_history"][-1]
        for i in range(5):
            memory["totals"][i] += last[i]
        memory["seen"] += 1

    # Round 0: nothing to learn from yet.
    if memory["seen"] == 0:
        return [10, 15, 20, 25, 30]

    # --- 2. Estimate what each citadel costs to win ---------------------
    avg = [total / memory["seen"] for total in memory["totals"]]

    # Send a few troops more than their average. Gamble harder when behind.
    if state["my_score"] < state["opp_score"]:
        margin = random.randint(3, 7)
    else:
        margin = random.randint(1, 4)
    cost = [int(a) + margin for a in avg]

    # --- 3. Buy the best-value citadels, with noise to stay unpredictable
    order = sorted(
        range(5),
        key=lambda i: CASTLE_VALUES[i] / cost[i] * random.uniform(0.85, 1.15),
        reverse=True,
    )

    move = [0, 0, 0, 0, 0]
    budget = 100
    for i in order:
        if cost[i] <= budget:
            move[i] = cost[i]
            budget -= cost[i]

    # --- 4. Scatter leftovers one at a time across our top 3 targets ----
    while budget > 0:
        move[random.choice(order[:3])] += 1
        budget -= 1

    return move  # 5 non-negative ints, sum is exactly 100
`,
  },
];

export interface ManualSnippet {
  title: string;
  blurb: string;
  code: string;
}

export const MANUAL_SNIPPETS: ManualSnippet[] = [
  {
    title: "Inspect the opponent's last move",
    blurb: "opp_history is empty in round 0, so guard before indexing.",
    code: `if state["opp_history"]:
    last = state["opp_history"][-1]   # e.g. [20, 20, 20, 20, 20]
    weakest = min(range(5), key=lambda i: last[i])
else:
    last = None`,
  },
  {
    title: "Track opponent averages in memory",
    blurb: "Mutate memory in place. Reassigning it won't persist.",
    code: `if "totals" not in memory:
    memory["totals"] = [0, 0, 0, 0, 0]
if state["opp_history"]:
    for i, troops in enumerate(state["opp_history"][-1]):
        memory["totals"][i] += troops
seen = max(1, len(state["opp_history"]))
avg = [t / seen for t in memory["totals"]]`,
  },
  {
    title: "Force any list into a legal move",
    blurb: "Round down to ints, then top up the best citadel to hit 100 exactly.",
    code: `def legalize(raw):
    move = [max(0, int(x)) for x in raw]   # no floats, no negatives
    while sum(move) > 100:
        move[move.index(max(move))] -= 1
    move[4] += 100 - sum(move)             # leftovers to Main Quad (30 pts)
    return move`,
  },
];
