"""Typed, allowlisted low-risk tool implementations."""

from __future__ import annotations

import ast
import operator
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Callable

# Safe arithmetic operators for AST calculator (no eval/exec, no attribute access, no calls).
_BINARY_OPS: dict[type[ast.operator], Callable[[float, float], float]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_UNARY_OPS: dict[type[ast.unaryop], Callable[[float], float]] = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}

_MAX_EXPONENT = 100
_MAX_EXPRESSION_LEN = 200
_MAX_AST_NODES = 64
_MAX_AST_DEPTH = 16


@dataclass(frozen=True)
class ToolExecutionResult:
    ok: bool
    output: str
    data: dict[str, Any]
    error: str | None = None
    error_code: str | None = None
    retryable: bool = False
    untrusted: bool = False


def safe_calculate(expression: str) -> ToolExecutionResult:
    """Evaluate a basic arithmetic expression via restricted AST traversal."""
    expr = (expression or "").strip()
    if not expr or len(expr) > _MAX_EXPRESSION_LEN:
        return ToolExecutionResult(
            ok=False,
            output="",
            data={},
            error=f"Expression must be between 1 and {_MAX_EXPRESSION_LEN} characters.",
            error_code="invalid_expression",
        )
    try:
        tree = ast.parse(expr, mode="eval")
    except SyntaxError:
        return ToolExecutionResult(
            ok=False,
            output="",
            data={},
            error="Invalid arithmetic syntax.",
            error_code="invalid_syntax",
        )

    if sum(1 for _ in ast.walk(tree)) > _MAX_AST_NODES:
        return ToolExecutionResult(
            ok=False,
            output="",
            data={},
            error=f"Expression complexity exceeds safety limit ({_MAX_AST_NODES} nodes).",
            error_code="expression_too_complex",
        )

    def _eval(node: ast.AST, depth: int = 0) -> float:
        if depth > _MAX_AST_DEPTH:
            raise ValueError(f"Expression nesting exceeds safety limit ({_MAX_AST_DEPTH}).")
        if isinstance(node, ast.Expression):
            return _eval(node.body, depth + 1)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
            return float(node.value)
        if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
            return _UNARY_OPS[type(node.op)](_eval(node.operand, depth + 1))
        if isinstance(node, ast.BinOp) and type(node.op) in _BINARY_OPS:
            left = _eval(node.left, depth + 1)
            right = _eval(node.right, depth + 1)
            if isinstance(node.op, ast.Pow):
                if abs(right) > _MAX_EXPONENT:
                    raise ValueError(f"Exponent magnitude exceeds safety limit ({_MAX_EXPONENT}).")
                if abs(left) > 1e6 and abs(right) > 10:
                    raise ValueError("Exponentiation operands exceed safety limit.")
            if isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)) and right == 0:
                raise ZeroDivisionError("Division by zero.")
            return _BINARY_OPS[type(node.op)](left, right)
        raise ValueError(f"Disallowed expression node: {type(node).__name__}")

    try:
        value = _eval(tree)
    except (ValueError, ZeroDivisionError, OverflowError) as exc:
        return ToolExecutionResult(
            ok=False,
            output="",
            data={},
            error=str(exc),
            error_code="calculation_error",
        )

    formatted = str(int(value)) if value.is_integer() else f"{value:.6f}".rstrip("0").rstrip(".")
    return ToolExecutionResult(
        ok=True,
        output=f"{expr} = {formatted}",
        data={"expression": expr, "value": value, "formatted": formatted},
    )


def get_datetime_info(tz_label: str = "UTC") -> ToolExecutionResult:
    """Return current UTC timestamp and calendar metadata."""
    now = datetime.now(timezone.utc)
    return ToolExecutionResult(
        ok=True,
        output=f"UTC: {now.isoformat()} (weekday: {now.strftime('%A')})",
        data={
            "utc_iso": now.isoformat(),
            "date": now.date().isoformat(),
            "weekday": now.strftime("%A"),
            "requested_tz": tz_label or "UTC",
        },
    )


def search_user_documents(
    query: str,
    documents: list[dict[str, str]],
    max_results: int = 3,
) -> ToolExecutionResult:
    """Keyword-ranked search over caller-scoped user documents (marked untrusted)."""
    tokens = [t for t in re.findall(r"[a-z0-9]{2,}", (query or "").lower())]
    if not tokens:
        return ToolExecutionResult(
            ok=False,
            output="",
            data={},
            error="Search query must include at least one alphanumeric term of length >= 2.",
            error_code="invalid_query",
        )
    scored: list[tuple[int, dict[str, str]]] = []
    for doc in documents:
        haystack = f"{doc.get('title', '')} {doc.get('content', '')}".lower()
        score = sum(haystack.count(tok) for tok in tokens)
        if score > 0:
            scored.append((score, doc))
    scored.sort(key=lambda item: item[0], reverse=True)
    top = scored[:max(1, min(max_results, 5))]
    if not top:
        return ToolExecutionResult(
            ok=True,
            output="No matching user documents found.",
            data={"matches": [], "query": query},
            untrusted=True,
        )
    matches = [
        {
            "document_id": doc.get("id", ""),
            "title": doc.get("title", "Untitled"),
            "snippet": doc.get("content", "")[:400],
            "relevance_hits": score,
        }
        for score, doc in top
    ]
    lines = [f"[{m['document_id']}] {m['title']}: {m['snippet']}" for m in matches]
    return ToolExecutionResult(
        ok=True,
        output="\n".join(lines),
        data={"matches": matches, "query": query},
        untrusted=True,
    )


def compute_text_metrics(text: str) -> ToolExecutionResult:
    """Compute safe read-only word, line, and character counts."""
    raw = text or ""
    words = re.findall(r"\S+", raw)
    lines = raw.splitlines() or ([""] if not raw else [raw])
    sentences = [s for s in re.split(r"[.!?]+", raw) if s.strip()]
    data = {
        "characters": len(raw),
        "words": len(words),
        "lines": len(lines),
        "sentences": len(sentences),
    }
    return ToolExecutionResult(
        ok=True,
        output=f"{data['words']} words, {data['sentences']} sentences, {data['lines']} lines, {data['characters']} chars",
        data=data,
    )
