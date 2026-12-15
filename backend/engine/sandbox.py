import ast
import importlib
import multiprocessing as mp
import queue as queue_mod
import random as random_mod
import traceback
import types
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

# Attribute names that expose interpreter frames, letting code walk up into the engine
# (and from there reach real builtins or the opponent's memory).
FRAME_ATTRS = {
    "gi_frame", "gi_code", "gi_yieldfrom",
    "cr_frame", "cr_code", "cr_await",
    "ag_frame", "ag_code", "ag_await",
    "f_back", "f_globals", "f_builtins", "f_locals", "f_code",
    "tb_frame", "tb_next",
}
# str.format / format_map resolve "{0.attr}" paths at runtime, bypassing the AST attribute checks.
# f-strings stay allowed: their attribute access is ordinary AST the checks can see.
FORMAT_ATTRS = {"format", "format_map"}

# `typing` is only useful to bots for annotations; the rest of it (get_type_hints, ForwardRef, ...)
# evaluates strings as code.
TYPING_EXPORTS = {
    "Any", "Callable", "Collection", "Counter", "DefaultDict", "Deque", "Dict", "Final",
    "FrozenSet", "Generator", "Hashable", "Iterable", "Iterator", "List", "Literal", "Mapping",
    "MutableMapping", "MutableSequence", "MutableSet", "NamedTuple", "Optional", "OrderedDict",
    "Sequence", "Set", "Tuple", "Type", "TypeVar", "Union", "cast",
}

DEFAULT_MATCH_TIMEOUT_SEC = 2.0

class SandboxSecurityError(Exception):
    """Raised when submitted bot code violates AST safety policies."""


class BotLoadError(SandboxSecurityError):
    """Raised when bot code fails while loading (top-level code outside `play_round`).

    Subclasses SandboxSecurityError so every route that already maps sandbox
    rejections to HTTP 400 handles load failures the same way.
    """


def _student_line(exc: BaseException) -> int | None:
    """Returns the line in the student's source where `exc` was raised, if any."""
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename == "<student_bot>"]
    return frames[-1].lineno if frames else None


def _reject_string_annotations(node: ast.AST) -> None:
    """Rejects string literals inside annotations.

    Libraries such as functools.singledispatch evaluate string annotations with eval(),
    which would run code the AST checks never saw.
    """
    if isinstance(node, ast.AnnAssign):
        annotations = [node.annotation]
    else:
        args = node.args
        all_args = [*args.posonlyargs, *args.args, *args.kwonlyargs, args.vararg, args.kwarg]
        annotations = [a.annotation for a in all_args if a is not None]
        annotations.append(getattr(node, "returns", None))
    for ann in annotations:
        if ann is None:
            continue
        for sub in ast.walk(ann):
            if isinstance(sub, ast.Constant) and isinstance(sub.value, str):
                raise SandboxSecurityError(
                    f"String annotations are not allowed (line {sub.lineno}); "
                    "write the type directly, e.g. `x: list[int]`."
                )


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

        elif isinstance(node, ast.Name) and node.id.startswith("__"):
            # Covers aliasing tricks like `imp = __import__` and `__builtins__` lookups.
            raise SandboxSecurityError(f"Use of dunder name '{node.id}' is forbidden.")

        elif isinstance(node, ast.Attribute):
            if node.attr.startswith("__"):
                raise SandboxSecurityError(f"Access to dunder attribute '{node.attr}' is forbidden.")
            if node.attr in FRAME_ATTRS:
                raise SandboxSecurityError(f"Access to frame attribute '{node.attr}' is forbidden.")
            if node.attr in FORMAT_ATTRS:
                raise SandboxSecurityError(
                    f"`.{node.attr}()` is not allowed; use an f-string instead."
                )

        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda, ast.AnnAssign)):
            _reject_string_annotations(node)

        if isinstance(node, ast.FunctionDef) and node.name == "play_round":
            has_play_round = True

    if not has_play_round:
        raise SandboxSecurityError("Bot code must define `def play_round(state, memory):`.")


def _module_proxy(
    module: types.ModuleType,
    cache: dict[str, types.ModuleType],
    rng: random_mod.Random,
) -> types.ModuleType:
    """Returns a per-bot copy of an allowed module with only its safe public attributes.

    Drops private names and any attribute that is a module outside the allowed package
    (e.g. `typing.sys`, `random._os`), trims `typing` to annotation helpers, and rebinds the
    `random` module's functions to this bot's own generator so bots can't seed or patch
    each other's randomness.
    """
    name = module.__name__
    if name in cache:
        return cache[name]
    proxy = types.ModuleType(name)
    cache[name] = proxy  # register before recursing into submodules
    shared_rng = getattr(random_mod, "_inst", None)

    for attr, value in vars(module).items():
        if attr.startswith("_"):
            continue
        if name == "typing" and attr not in TYPING_EXPORTS:
            continue
        if isinstance(value, types.ModuleType):
            if value.__name__.startswith(name + "."):
                setattr(proxy, attr, _module_proxy(value, cache, rng))
            continue
        if name == "random" and getattr(value, "__self__", None) is shared_rng is not None:
            value = getattr(rng, attr)
        setattr(proxy, attr, value)
    return proxy


def _make_safe_import(cache: dict[str, types.ModuleType], rng: random_mod.Random):
    """Builds the `__import__` exposed to one bot: allowlisted modules only, as proxies."""

    def safe_import(name, globals=None, locals=None, fromlist=(), level=0):
        if level != 0:
            raise ImportError("Relative imports are not allowed.")
        root = name.split(".")[0]
        if root not in ALLOWED_IMPORTS:
            raise ImportError(f"Import '{name}' is not allowed.")
        target = importlib.import_module(name)  # loads submodules before proxying
        if fromlist:
            return _module_proxy(target, cache, rng)
        return _module_proxy(importlib.import_module(root), cache, rng)

    return safe_import


def _compile_bot(source_code: str, label: str = "Bot"):
    """Compiles validated source code in a restricted namespace and returns play_round.

    Raises BotLoadError if the top-level code raises or doesn't leave a callable play_round.
    """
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
        # Needed for `import` statements; only reachable via import syntax (dunder names are
        # rejected by the AST check) and only returns allowlisted module proxies.
        "__import__": _make_safe_import({}, random_mod.Random()),
    }
    namespace: dict[str, Any] = {"__builtins__": safe_builtins}
    try:
        exec(compile(source_code, "<student_bot>", "exec"), namespace)  # noqa: S102
    except BaseException as exc:  # noqa: BLE001 - includes SystemExit raised by student code
        line = _student_line(exc)
        where = f" (line {line})" if line else ""
        raise BotLoadError(
            f"{label} failed to load{where}: {type(exc).__name__}: {exc}. "
            "Code outside `play_round` runs at load time and must not raise."
        ) from None
    bot_fn = namespace.get("play_round")
    if not callable(bot_fn):
        raise BotLoadError(f"{label}: `play_round` must be a callable function.")
    return bot_fn


def _worker_load_bot(code: str, label: str, result_queue: mp.Queue) -> None:
    """Child-process target that only loads a bot, to surface top-level errors."""
    try:
        _compile_bot(code, label)
        result_queue.put(("OK", None))
    except BotLoadError as exc:
        result_queue.put(("LOAD_ERR", str(exc)))
    except BaseException as exc:  # noqa: BLE001
        result_queue.put(("ERR", f"{type(exc).__name__}: {exc}"))


def _worker_run_match(
    code_a: str,
    code_b: str,
    total_rounds: int,
    labels: tuple[str, str],
    result_queue: mp.Queue,
) -> None:
    """Target function executed inside an isolated child process."""
    try:
        bot_a = _compile_bot(code_a, labels[0])
        bot_b = _compile_bot(code_b, labels[1])
        result = run_match(bot_a, bot_b, total_rounds=total_rounds)
        result_queue.put(("OK", asdict(result)))
    except BotLoadError as exc:
        result_queue.put(("LOAD_ERR", str(exc)))
    except BaseException as exc:  # noqa: BLE001
        result_queue.put(("ERR", f"{type(exc).__name__}: {exc}"))


def _run_in_child(target, args: tuple, timeout_sec: float, timeout_msg: str):
    """Runs `target(*args, queue)` in a spawned process and returns its (status, payload)."""
    ctx = mp.get_context("spawn")
    result_queue: mp.Queue = ctx.Queue()
    proc = ctx.Process(target=target, args=(*args, result_queue))
    proc.start()
    proc.join(timeout=timeout_sec)

    if proc.is_alive():
        proc.terminate()
        proc.join()
        raise TimeoutError(timeout_msg)

    try:
        # The child has exited, so anything it put is already flushed; never block forever.
        status, payload = result_queue.get(timeout=1.0)
    except queue_mod.Empty:
        raise RuntimeError(
            f"Sandbox process exited without a result (exit code {proc.exitcode})."
        ) from None

    if status == "LOAD_ERR":
        raise BotLoadError(payload)
    if status == "ERR":
        raise RuntimeError(f"Sandbox execution failed: {payload}")
    return payload


def check_bot_loads(
    code: str,
    timeout_sec: float = DEFAULT_MATCH_TIMEOUT_SEC,
    label: str = "Bot",
) -> None:
    """Validates the AST, then loads the bot in a sandboxed child to catch top-level errors."""
    validate_bot_ast(code)
    _run_in_child(
        _worker_load_bot,
        (code, label),
        timeout_sec,
        f"{label} took longer than {timeout_sec}s to load (code outside `play_round` may loop forever).",
    )


def run_sandboxed_match(
    code_a: str,
    code_b: str,
    total_rounds: int = 100,
    timeout_sec: float = DEFAULT_MATCH_TIMEOUT_SEC,
    labels: tuple[str, str] = ("Bot A", "Bot B"),
) -> MatchResult:
    """Validates ASTs for both bots and runs their match inside a time-bounded subprocess.

    Raises SandboxSecurityError (incl. BotLoadError) for rejected code, TimeoutError on timeout.
    """
    validate_bot_ast(code_a)
    validate_bot_ast(code_b)

    payload = _run_in_child(
        _worker_run_match,
        (code_a, code_b, total_rounds, labels),
        timeout_sec,
        f"Match exceeded {timeout_sec}s execution limit (possible infinite loop).",
    )
    return MatchResult(**payload)