import inspect

from engine.house_bots import HOUSE_BOTS
from engine.sandbox import SandboxSecurityError, run_sandboxed_match, validate_bot_ast
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title="Stanford Blotto Arena API", version="0.1.0")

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
        validate_bot_ast(req.code)
        return {"valid": True, "error": None}
    except SandboxSecurityError as exc:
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
        result = run_sandboxed_match(req.code_a, code_b, total_rounds=req.rounds)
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
    }
