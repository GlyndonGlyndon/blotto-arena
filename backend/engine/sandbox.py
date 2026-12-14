import ast
import multiprocessing as mp
from dataclasses import asdict
from typing import Any

from engine.game import MatchResult, run_match

ALLOWED_IMPORTS = {
    "math",
    "random",
    "statistics",
    "collections",
    "itertools",
    "copy",
    "functools",
    "heapq",
    "bisect",
    "typing",
}

BLOCKED_CALLS = {
    "open",
    "exec",
    "eval",
    "compile",
    "__import__",
    "getattr",
    "setattr",
    "delattr",
    "globals",
    "locals",
    "vars",
    "input",
    "breakpoint",
}

DEFAULT_MATCH_TIMEOUT_SEC = 2.0

class SandboxSecurityError(Exception):
    """Raised when submitted bot code violates AST safety policies."""


def validate_bot_ast(source_code: str) -> None:
    """Inspects user Python code via AST before execution to block unsafe operations."""
    if not source_code or not source_code.strip():
        raise SandboxSecurityError("Bot code cannot be empty.")

    try:
        tree = ast.parse(source_code)
    except SyntaxError as exc:
        raise SandboxSecurityError(f"Syntax error on line {exc.lineno}: {exc.msg}") from exc

    has_play_round = False

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root_pkg = alias.name.split(".")[0]
                if root_pkg not in ALLOWED_IMPORTS:
                    raise SandboxSecurityError(f"Import '{alias.name}' is not allowed.")

        elif isinstance(node, ast.ImportFrom):
            if node.module is None:
                raise SandboxSecurityError("Relative imports are not allowed.")
            root_pkg = node.module.split(".")[0]
            if root_pkg not in ALLOWED_IMPORTS:
                raise SandboxSecurityError(f"Import from '{node.module}' is not allowed.")

        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            if node.func.id in BLOCKED_CALLS:
                raise SandboxSecurityError(f"Call to '{node.func.id}()' is forbidden.")

        elif isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            raise SandboxSecurityError(f"Access to dunder attribute '{node.attr}' is forbidden.")

        elif isinstance(node, ast.FunctionDef) and node.name == "play_round":
            has_play_round = True

    if not has_play_round:
        raise SandboxSecurityError("Bot code must define `def play_round(state, memory):`.")


def _compile_bot(source_code: str):
    """Compiles validated source code in a restricted namespace and returns play_round."""
    safe_builtins = {
        "abs": abs,
        "all": all,
        "any": any,
        "bool": bool,
        "dict": dict,
        "enumerate": enumerate,
        "float": float,
        "int": int,
        "len": len,
        "list": list,
        "max": max,
        "min": min,
        "range": range,
        "round": round,
        "set": set,
        "sorted": sorted,
        "str": str,
        "sum": sum,
        "tuple": tuple,
        "zip": zip,
        "__import__": __import__,
    }
    namespace: dict[str, Any] = {"__builtins__": safe_builtins}
    exec(compile(source_code, "<student_bot>", "exec"), namespace)  # noqa: S102
    bot_fn = namespace.get("play_round")
    if not callable(bot_fn):
        raise SandboxSecurityError("`play_round` must be a callable function.")
    return bot_fn


def _worker_run_match(
    code_a: str,
    code_b: str,
    total_rounds: int,
    result_queue: mp.Queue,
) -> None:
    """Target function executed inside an isolated child process."""
    try:
        bot_a = _compile_bot(code_a)
        bot_b = _compile_bot(code_b)
        result = run_match(bot_a, bot_b, total_rounds=total_rounds)
        result_queue.put(("OK", asdict(result)))
    except Exception as exc:  # noqa: BLE001
        result_queue.put(("ERR", f"{type(exc).__name__}: {exc}"))


def run_sandboxed_match(
    code_a: str,
    code_b: str,
    total_rounds: int = 100,
    timeout_sec: float = DEFAULT_MATCH_TIMEOUT_SEC,
) -> MatchResult:
    """Validates ASTs for both bots and runs their match inside a time-bounded subprocess."""
    validate_bot_ast(code_a)
    validate_bot_ast(code_b)

    ctx = mp.get_context("spawn")
    queue: mp.Queue = ctx.Queue()
    proc = ctx.Process(target=_worker_run_match, args=(code_a, code_b, total_rounds, queue))
    proc.start()
    proc.join(timeout=timeout_sec)

    if proc.is_alive():
        proc.terminate()
        proc.join()
        raise TimeoutError(f"Match exceeded {timeout_sec}s execution limit (possible infinite loop).")
    status, payload = queue.get()
    
    if status == "ERR":
        raise RuntimeError(f"Sandbox execution failed: {payload}")

    return MatchResult(**payload)