# Blotto Arena

**A Colonel Blotto programming arena for Stanford.** Write a Python bot that splits 100 troops across five campus citadels, test it against house bots, watch the battle replay on an engraved campus map, and enlist it on a dorm-vs-dorm Elo leaderboard.

> *L'Arène de Colonel Blotto*: an 18th-century French military map, with Python inside.

---

## The game

[Colonel Blotto](https://en.wikipedia.org/wiki/Blotto_game) is a classic game-theory problem about splitting limited resources. Each round, both bots secretly split **100 troops** across **5 citadels**. On each citadel, the side with **strictly more troops** wins that citadel's points.

| Index | Citadel | Map name | Points |
| :---: | :--- | :--- | :---: |
| `0` | The Oval | *L'Ovale du Nord* | 10 |
| `1` | Lake Lagunita | *Lac de Lagunita* | 15 |
| `2` | Green Library | *Bibliothèque Verte* | 20 |
| `3` | Hoover Tower | *Tour de Hoover* | 25 |
| `4` | Main Quad | *La Grande Cour* | 30 |

- **Ties score nothing.** Equal troops on a citadel, including `0 vs 0`, give 0 points to both sides.
- **Matches last several rounds** (100 by default, up to 200), and points add up across rounds. The higher total wins.
- **Invalid moves forfeit.** Returning a bad move or raising an exception forfeits the match immediately.

There's no single best allocation: every strategy can be beaten by another. The interesting part is reading your opponent's history and adapting.

---

## Writing a bot

Define a single function:

```python
def play_round(state, memory):
    # Round 0: no history yet, so open proportional to citadel value.
    if state["round_num"] == 0:
        return [10, 15, 20, 25, 30]

    last = state["opp_history"][-1]
    move = [0, 0, 0, 0, 0]
    budget = 100

    # Outbid the opponent's last move by 1, most valuable citadel first.
    for i in (4, 3, 2, 1, 0):
        need = last[i] + 1
        if need <= budget:
            move[i] = need
            budget -= need

    move[4] += budget  # leftover troops reinforce the Main Quad
    return move
```

This bot beats the first four house bots. It's also easy to exploit, because it always reacts to the *last* round. Can you write a bot that beats it?

### Your move

`play_round` must return a **list of 5 non-negative integers that sum to exactly 100**. A `float` or a `bool` counts as invalid, even if its value is a whole number.

### `state`

| Key | Type | Meaning |
| :--- | :--- | :--- |
| `round_num` | `int` | Current round, counting from 0 |
| `my_history` | `list[list[int]]` | Your past moves, oldest first (`[]` on round 0) |
| `opp_history` | `list[list[int]]` | Opponent's past moves, oldest first (`[]` on round 0) |
| `my_score` | `int` | Your total score so far |
| `opp_score` | `int` | Opponent's total score so far |

### `memory`

A `dict` that starts empty (`{}`) on round 0 and **keeps its contents across every round of a single match**. Use it to store anything you like, such as running averages or detected patterns. It's private to your bot and resets between matches.

### Sandbox rules

Bot code runs in a restricted sandbox:

- **Time limit: 2.0 seconds per match,** covering both bots and all rounds together. A match that runs over is cancelled and no result is recorded.
- **Only 20 built-ins:** `abs all any bool dict enumerate float int len list max min range round set sorted str sum tuple zip`. Anything else, including `print`, `isinstance`, `map` and `next`, raises `NameError`.
- **Allowed imports:** `math random statistics collections itertools copy functools heapq bisect typing`. `typing` only exposes type-hint names such as `Any`, `List` and `Optional`.
- **Not allowed:**
  - names or attributes with double underscores (`__class__`, `__builtins__`)
  - `.format()` (use f-strings)
  - string type annotations
  - frame inspection (`gi_frame`, `f_back`, …)
  - file, network or OS access
- **Top-level code runs when your bot loads.** If code outside `play_round` raises, your bot is rejected with the error and line number.
- **Each bot gets its own `random` generator,** so seeding or patching it can't affect your opponent.

The in-app **Field Manual** has the same reference plus code snippets.

### House bots

| Bot | Strategy |
| :--- | :--- |
| `UniformBot` | `[20, 20, 20, 20, 20]` every round |
| `ProportionalBot` | Matches citadel values: `[10, 15, 20, 25, 30]` |
| `TopThreeRushBot` | Gives up the 10 and 15 citadels to overwhelm the 20, 25 and 30 |
| `CounterAdaptiveBot` | Tracks your average per citadel and outbids you on the most valuable ones it can win |
| `GrandMarshalBot` | *Classified.* See the final challenge below |

### The final challenge: `GrandMarshalBot`

`GrandMarshalBot` is the arena's final commander, built to be very hard to beat. Its strategy isn't explained in the app, but nothing about it is secret: the complete source is the `grand_marshal_bot` function in [`backend/engine/house_bots.py`](backend/engine/house_bots.py), with field notes in the comments.

Study it, reverse-engineer it, and write a bot that beats it. It's **Tier V**, the last stage of the House Commander Gauntlet: pick it from the **House Commanders** list in the Workshop to spar against it.

---

## Ranked play

Enlist a bot with a name, your SUNet and your dorm, then challenge other enlisted bots.

- **Elo:** every bot starts at **1200**, with a K-factor of **32**.
- **Dorm standings:** dorms are ranked by their bots' **average Elo**.
- **Dorms:** Branner, Evgr, FloMo, GovCo, Lagunita, Roble, Row, Stern, Toyon, Wilbur.

---

## Running locally

**Requirements:** Python 3.15 and Node.js 26 (the versions used in development).

### Backend (FastAPI on port 8000)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

cd backend
uvicorn api.main:app --reload --port 8000
```

The SQLite database (`backend/blotto.db`) is created automatically on first run. To fill an empty arena with six starter bots and an opening round-robin, run `python scripts/seed_arena.py` from `backend/`. It's safe to re-run: existing bots are skipped, and matches are only created while the matches table is empty.

### Frontend (Next.js on port 3000)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:3000** (or `http://127.0.0.1:3000`; the API allows both by default).

The frontend calls the API at `http://127.0.0.1:8000` by default. To point it somewhere else, set `NEXT_PUBLIC_API_URL`.

### Tests and checks

```bash
pytest -v                       # from the repo root
ruff check backend/
cd frontend && npm run lint && npm run build
```

---

## Deploying

The backend deploys as a container with `backend/` as the service root (Railway or Fly.io); the frontend deploys to Vercel.

1. **Backend.** Build `backend/Dockerfile`, mount a persistent volume at `/data`, and point the platform's health check at `GET /api/health`. The image runs a single uvicorn worker on `$PORT`. That's deliberate: the rate limiter keeps its counts in process memory.
2. **Seed once.** Run `python scripts/seed_arena.py` inside the running container to populate `/data/blotto.db`.
3. **Frontend.** Set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SITE_URL` in Vercel *before* building, because Next.js bakes `NEXT_PUBLIC_*` values into the build.
4. **Close the loop.** Set the backend's `CORS_ORIGINS` to the Vercel domain.

| Variable | Where | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `BLOTTO_DB_PATH` | backend | `backend/blotto.db` (`/data/blotto.db` in the image) | SQLite file; its folder is created if missing. WAL mode is enabled automatically. |
| `CORS_ORIGINS` | backend | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated origins allowed to call the API |
| `BLOTTO_TRUSTED_PROXIES` | backend | `0` (`1` in the image) | Reverse proxies in front of the API, so rate limits see real client IPs |
| `BLOTTO_RATE_LIMIT` | backend | `1` | Set to `0` to disable rate limiting |
| `NEXT_PUBLIC_API_URL` | frontend | `http://127.0.0.1:8000` | API base URL |
| `NEXT_PUBLIC_SITE_URL` | frontend | `http://localhost:3000` | Public site URL, used for absolute link-preview (Open Graph) URLs |

---

## API

| Method | Route | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Liveness check |
| `GET` | `/api/health` | Health check that also reads the database (`503` if it's unreachable) |
| `GET` | `/api/house-bots` | List house bots and their strategies |
| `GET` | `/api/dorms` | List dorms |
| `POST` | `/api/validate` | Check that bot code passes the sandbox and loads (`{valid, error}`) |
| `POST` | `/api/simulate` | Practice match against a house bot or custom code (not ranked) |
| `POST` | `/api/bots` | Enlist a bot on the leaderboard |
| `POST` | `/api/matches` | Ranked match between two enlisted bots; updates Elo |
| `GET` | `/api/leaderboard` | Bot standings (`?dorm=` and `?limit=` optional) |
| `GET` | `/api/leaderboard/dorms` | Dorm standings |
| `GET` | `/api/matches/{id}` | Replay of a ranked match |

Rejected bot code returns **400** with an error message. A match over the time limit returns **408**.

---

## Project structure

```
backend/
  api/main.py          FastAPI routes, CORS, health checks
  api/ranked.py        Ranked match execution (shared by the API and the seed script)
  engine/game.py       Match loop, scoring, citadel weights, `state` contract
  engine/validator.py  Move validation
  engine/sandbox.py    Syntax checks, restricted imports, built-ins, timeout
  engine/house_bots.py Built-in opponents
  engine/elo.py        Elo ratings
  db/database.py       SQLite storage and leaderboards
  scripts/seed_arena.py  Day-1 starter bots and opening matches
  tests/               pytest suite
  Dockerfile           Production image (single uvicorn worker, /data volume)
frontend/
  app/page.tsx         Arena page: editor, sparring, enlistment, leaderboards
  app/opengraph-image.tsx  Social preview card for shared links
  assets/fonts/        Libre Baskerville TTFs for the preview card (SIL OFL, see OFL.txt)
  components/          CampusMap (replay), BattleDispatch, FieldManual, BotEditor
  lib/api.ts           API client and types
  lib/botTemplates.ts  Starter code and example bots
```

---

## Security note

Submitted code is checked before it runs, executed with restricted imports and built-ins, and run in a separate process with a time limit. Python can't be fully locked down from inside the same process, though. Before opening the arena to the public, run the match process somewhere isolated at the operating-system level: a container with no network access, a read-only filesystem, a non-privileged user, and memory and CPU limits.

If you find a way out of the sandbox, please report it privately, not in a public issue.