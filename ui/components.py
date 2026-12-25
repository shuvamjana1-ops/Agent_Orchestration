"""Reusable Streamlit components matching design.md component inventory."""

from __future__ import annotations

from typing import Any, Callable

import streamlit as st

STATUS_META: dict[str, tuple[str, str]] = {
    "queued": ("Queued", "neutral"),
    "running": ("Running", "blue"),
    "waiting_for_review": ("Waiting for review", "amber"),
    "succeeded": ("Succeeded", "green"),
    "failed": ("Failed", "red"),
    "cancelled": ("Cancelled", "muted"),
}


def status_badge(status: str) -> None:
    label, tone = STATUS_META.get(status, (status.title(), "neutral"))
    prefix = {
        "queued": "○",
        "running": "●",
        "waiting_for_review": "▲",
        "succeeded": "✓",
        "failed": "✕",
        "cancelled": "—",
    }.get(status, "•")
    st.caption(f"**{prefix} {label}**  (`{tone}`)")


def error_notice(message: str, recovery_hint: str | None = None) -> None:
    if recovery_hint:
        st.error(f"{message}\n\nNext step: {recovery_hint}")
    else:
        st.error(message)


def provider_status_card(name: str, info: dict[str, Any]) -> None:
    configured = bool(info.get("configured"))
    model = info.get("default_model", "—")
    reason = info.get("reason")
    st.markdown(f"**{name.title()}** — `{model}`")
    if configured:
        st.caption("✓ Configured and available")
    else:
        st.caption(f"✕ Not configured — {reason or 'Missing credential in environment.'}")


def render_run_timeline(events: list[dict[str, Any]]) -> None:
    if not events:
        st.info("No trace events recorded yet.")
        return
    for ev in events:
        outcome = ev.get("outcome", "info")
        tool_name = ev.get("tool_name")
        title = f"#{ev.get('sequence', '?')} · {ev.get('actor')} · `{ev.get('node')}` — {outcome}"
        if tool_name:
            title += f" (`{tool_name}`)"
        with st.expander(title, expanded=False):
            st.write(ev.get("summary", ""))
            st.caption(f"Timestamp: `{ev.get('created_at', '')}` · Event: `{ev.get('event_type', '')}`")
            if ev.get("metadata"):
                st.json(ev["metadata"])


def render_tool_call_details(invocations: list[dict[str, Any]]) -> None:
    if not invocations:
        st.caption("No tool calls recorded for this run.")
        return
    for inv in invocations:
        label = f"`{inv.get('tool_name')}` ({inv.get('specialist')}) — {inv.get('status')} ({inv.get('duration_ms', 0)} ms)"
        with st.expander(label, expanded=False):
            st.markdown("**Input summary**")
            st.code(str(inv.get("input_summary", "")))
            st.markdown("**Output summary (untrusted content isolated)**")
            st.code(str(inv.get("output_summary", "")))


def render_review_decision_panel(
    item: dict[str, Any],
    on_submit: Callable[[str, str, str, str | None], None],
) -> None:
    st.subheader(f"Review paused — `{item['reason_code']}`")
    st.warning(item["pause_reason"])
    st.markdown(f"**Context:** {item.get('context_summary', '')}")
    st.markdown(f"**Proposed action:** {item.get('proposed_action', '')}")

    if item.get("non_overridable"):
        st.info("This pause enforces a non-overridable policy boundary. Only Reject is permitted.")

    with st.expander("Inspect evidence & plan", expanded=False):
        st.json(item.get("evidence", {}))

    if item.get("state") != "pending":
        st.success(f"Decided: **{item.get('decision')}** — {item.get('reviewer_note') or 'No note'}")
        return

    allowed = set(item.get("allowed_actions") or ["reject"])
    note = st.text_area("Reviewer note (optional)", key=f"note_{item['id']}")
    edited = None
    if "edit" in allowed:
        edited = st.text_area(
            "Edited instructions (required when clicking Edit instructions)",
            key=f"edit_{item['id']}",
        )

    cols = st.columns(4)
    if "approve" in allowed and cols[0].button("Approve and continue", key=f"app_{item['id']}", type="primary"):
        on_submit(item["id"], "approve", note, None)
    if "edit" in allowed and cols[1].button("Edit instructions", key=f"edt_{item['id']}"):
        on_submit(item["id"], "edit", note, edited)
    if "retry" in allowed and cols[2].button("Retry step", key=f"rty_{item['id']}"):
        on_submit(item["id"], "retry", note, None)
    if "reject" in allowed and cols[3].button("Reject", key=f"rej_{item['id']}"):
        on_submit(item["id"], "reject", note, None)
