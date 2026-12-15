import inspect
import sqlite3

# Add resolve_round to your existing import from engine.game
from engine.game import resolve_round


def serialize_history(result) -> list[dict]:
    rounds = []
    for idx, (alloc_a, alloc_b) in enumerate(
        zip(result.history_a, result.history_b), start=1
    ):
        pts_a, pts_b = resolve_round(alloc_a, alloc_b)
        rounds.append(
            {
                "round": idx,
                "alloc_a": list(alloc_a),
                "alloc_b": list(alloc_b),
                "score_a": pts_a,
                "score_b": pts_b,
            }
        )
    return rounds

from db.database import (
    DEFAULT_DB_PATH,
    STANFORD_DORMS,
    create_bot,
    get_bot,
    get_bot_leaderboard,
    get_dorm_leaderboard,
    init_db,
    record_ranked_match,
)
from engine.elo import update_elo
from engine.house_bots import HOUSE_BOTS
from engine.sandbox import SandboxSecurityError, check_bot_loads, run_sandboxed_match
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title="Stanford Blotto Arena API", version="0.1.0")
DB_PATH = DEFAULT_DB_PATH
init_db(DB_PATH)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ValidateCodeRequest(BaseModel):
    code: str


class SimulateMatchRequest(BaseModel):
    code_a: str = Field(..., description="Python source code defining play_round(state, memory)")
    opponent_house_bot: str | None = Field(
        default="UniformBot",
        description="Name of a built-in house bot, or None if code_b is provided",
    )
    code_b: str | None = Field(default=None, description="Optional custom opponent bot code")
    rounds: int = Field(default=100, ge=1, le=200)


def _house_bot_to_source(bot_name: str) -> str:
    """Converts a built-in house bot function into standalone source code for the sandbox."""
    bot_fn = HOUSE_BOTS[bot_name]
    raw_src = inspect.getsource(bot_fn)
    renamed = raw_src.replace(f"def {bot_fn.__name__}(", "def play_round(", 1)
    return f"import random\nfrom typing import Any\n\n{renamed}"


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.get("/api/house-bots")
def list_house_bots():
    return {
        "bots": [
            {"name": name, "description": (fn.__doc__ or "").strip()}
            for name, fn in HOUSE_BOTS.items()
        ]
    }


@app.post("/api/validate")
def validate_code(req: ValidateCodeRequest):
    try:
        check_bot_loads(req.code, label="Your bot")
        return {"valid": True, "error": None}
    except (SandboxSecurityError, TimeoutError) as exc:
        return {"valid": False, "error": str(exc)}


@app.post("/api/simulate")
def simulate_match(req: SimulateMatchRequest):
    if req.code_b:
        code_b = req.code_b
    elif req.opponent_house_bot in HOUSE_BOTS:
        code_b = _house_bot_to_source(req.opponent_house_bot)
    else:
        raise HTTPException(status_code=400, detail=f"Unknown house bot '{req.opponent_house_bot}'.")

    try:
        result = run_sandboxed_match(
            req.code_a, code_b, total_rounds=req.rounds, labels=("Your bot", "Opponent bot")
        )
    except SandboxSecurityError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TimeoutError as exc:
        raise HTTPException(status_code=408, detail=str(exc)) from exc

    return {
        "winner": result.winner,
        "score_a": result.score_a,
        "score_b": result.score_b,
        "rounds_played": result.rounds_played,
        "forfeit_by": result.forfeit_by,
        "forfeit_reason": result.forfeit_reason,
        "history_a": result.history_a,
        "history_b": result.history_b,
        "history": serialize_history(result),
    }

class SubmitBotRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=40)
    author: str = Field(..., min_length=2, max_length=40)
    dorm: str
    code: str


class RankedMatchRequest(BaseModel):
    bot_a_id: int
    bot_b_id: int
    rounds: int = Field(default=100, ge=1, le=200)


@app.get("/api/dorms")
def list_dorms():
    return {"dorms": sorted(STANFORD_DORMS)}


@app.post("/api/bots", status_code=201)
def submit_bot(req: SubmitBotRequest):
    if req.dorm not in STANFORD_DORMS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid dorm '{req.dorm}'. Choose from: {sorted(STANFORD_DORMS)}",
        )

    try:
        check_bot_loads(req.code, label="Your bot")
    except SandboxSecurityError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TimeoutError as exc:
        raise HTTPException(status_code=408, detail=str(exc)) from exc

    try:
        bot = create_bot(req.name.strip(), req.author.strip(), req.dorm, req.code, db_path=DB_PATH)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail=f"Bot name '{req.name}' is already taken.") from exc

    return {
        "id": bot["id"],
        "name": bot["name"],
        "author": bot["author"],
        "dorm": bot["dorm"],
        "elo": bot["elo"],
    }


@app.get("/api/leaderboard")
def leaderboard(limit: int = 50, dorm: str | None = None):
    return {"bots": get_bot_leaderboard(limit=limit, dorm=dorm, db_path=DB_PATH)}


@app.get("/api/leaderboard/dorms")
def dorm_leaderboard():
    return {"dorms": get_dorm_leaderboard(db_path=DB_PATH)}


@app.post("/api/matches")
def run_ranked_match(req: RankedMatchRequest):
    if req.bot_a_id == req.bot_b_id:
        raise HTTPException(status_code=400, detail="A bot cannot play a ranked match against itself.")

    bot_a = get_bot(req.bot_a_id, db_path=DB_PATH)
    bot_b = get_bot(req.bot_b_id, db_path=DB_PATH)
    if not bot_a or not bot_b:
        raise HTTPException(status_code=404, detail="One or both bot IDs were not found.")

    try:
        result = run_sandboxed_match(
            bot_a["code"],
            bot_b["code"],
            total_rounds=req.rounds,
            labels=(f"Bot '{bot_a['name']}'", f"Bot '{bot_b['name']}'"),
        )
    except SandboxSecurityError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TimeoutError as exc:
        raise HTTPException(status_code=408, detail=str(exc)) from exc

    new_elo_a, new_elo_b = update_elo(bot_a["elo"], bot_b["elo"], result.winner)
    match_id = record_ranked_match(
        bot_a_id=bot_a["id"],
        bot_b_id=bot_b["id"],
        winner=result.winner,
        score_a=result.score_a,
        score_b=result.score_b,
        rounds_played=result.rounds_played,
        new_elo_a=new_elo_a,
        new_elo_b=new_elo_b,
        forfeit_by=result.forfeit_by,
        db_path=DB_PATH,
    )

    return {
        "match_id": match_id,
        "winner": result.winner,
        "score_a": result.score_a,
        "score_b": result.score_b,
        "rounds_played": result.rounds_played,
        "forfeit_by": result.forfeit_by,
        "elo_a": round(new_elo_a, 1),
        "elo_b": round(new_elo_b, 1),
        "elo_delta_a": round(new_elo_a - bot_a["elo"], 1),
        "elo_delta_b": round(new_elo_b - bot_b["elo"], 1),
        "history": serialize_history(result),
    }
