"""Streamlit MVP client for the Agent Orchestration System.

All orchestration, policy, authorization, and persistence remain behind FastAPI.
"""

from __future__ import annotations

import os
import time
import uuid

import streamlit as st

from ui.api_client import ApiClientError, OrchestratorApiClient
from ui.components import (
    error_notice,
    provider_status_card,
    render_review_decision_panel,
    render_run_timeline,
    render_tool_call_details,
    status_badge,
)

st.set_page_config(page_title="Agent Orchestration System", layout="wide")

api = OrchestratorApiClient()
poll_interval = float(os.getenv("STREAMLIT_POLL_INTERVAL_SECONDS", "2"))

if "page" not in st.session_state:
    st.session_state.page = "New task"
if "selected_run_id" not in st.session_state:
    st.session_state.selected_run_id = None

NAV_ITEMS = ["New task", "Runs", "Review inbox", "Memory", "Settings"]
st.sidebar.title("Agent Orchestrator")
st.sidebar.caption("Inspectable multi-agent MVP")
st.session_state.page = st.sidebar.radio("Navigation", NAV_ITEMS, index=NAV_ITEMS.index(st.session_state.page))


def _render_new_task() -> None:
    st.header("New task")
    st.caption("Submit a bounded task. External side-effecting actions remain disabled in MVP; risky or failing steps pause for review.")
    try:
        cfg = api.settings()
    except ApiClientError as exc:
        error_notice(str(exc), "Verify FastAPI is running on STREAMLIT_API_BASE_URL.")
        return

    providers = cfg.get("providers", {})
    provider_names = list(providers.keys())
    with st.form("new_task_form"):
        task = st.text_area("Task", height=140, placeholder="e.g., Calculate (145 * 18) / 3 and summarize matching project notes.")
        col1, col2 = st.columns(2)
        provider = col1.selectbox("Provider", provider_names, index=0)
        memory_enabled = col2.checkbox("Enable long-term memory for this run", value=True)
        memory_scope = col2.text_input("Memory scope", value=cfg.get("default_memory_scope", "default"))

        with st.expander("Testing controls (simulated review triggers)", expanded=False):
            simulate_tool_failure = st.checkbox("Simulate tool failure to trigger human review", value=False)
            request_unknown_tool = st.checkbox("Request unallowlisted tool to test deny-by-default guard", value=False)

        submitted = st.form_submit_button("Submit task", type="primary")

    if submitted:
        if not task.strip():
            error_notice("Please enter a task before submitting.")
            return
        try:
            run = api.create_run(
                {
                    "task": task.strip(),
                    "provider": provider,
                    "memory_enabled": memory_enabled,
                    "memory_scope": memory_scope.strip() or "default",
                    "simulate_tool_failure": simulate_tool_failure,
                    "request_unknown_tool": request_unknown_tool,
                },
                idempotency_key=str(uuid.uuid4()),
            )
            st.session_state.selected_run_id = run["id"]
            st.session_state.page = "Runs"
            st.rerun()
        except ApiClientError as exc:
            error_notice(str(exc), "Configure missing provider keys in `.env` outside the UI, or check policy message.")


def _render_runs() -> None:
    st.header("Runs")
    status_filter = st.selectbox("Filter status", ["all", "active", "waiting_for_review", "terminal", "succeeded", "failed"])
    try:
        runs = api.list_runs(status_filter)
    except ApiClientError as exc:
        error_notice(str(exc))
        return

    if not runs:
        st.info("No runs found for this filter. Submit a task from New task.")
        return

    labels = {f"{r['task_title'][:55]} [{r['status']}] — {r['id'][:8]}": r["id"] for r in runs}
    default_idx = 0
    if st.session_state.selected_run_id in labels.values():
        default_idx = list(labels.values()).index(st.session_state.selected_run_id)
    chosen_label = st.selectbox("Select run", list(labels.keys()), index=default_idx)
    run_id = labels[chosen_label]
    st.session_state.selected_run_id = run_id

    try:
        detail = api.get_run(run_id)
        events = api.list_run_events(run_id)
    except ApiClientError as exc:
        error_notice(str(exc))
        return

    st.divider()
    col_head, col_act = st.columns([3, 1])
    with col_head:
        st.subheader(detail["task_title"])
        status_badge(detail["status"])
        st.caption(
            f"Run `{detail['id']}` · Thread `{detail['thread_id']}` · Provider `{detail['provider']}/{detail['model']}`"
        )
        if detail.get("deterministic_mode"):
            st.warning("Deterministic local mode — no external LLM API was called.")
    with col_act:
        if detail["status"] in ("queued", "running", "waiting_for_review"):
            if st.button("Cancel run", key=f"cancel_{run_id}"):
                api.cancel_run(run_id)
                st.rerun()
        if detail["status"] == "failed":
            if st.button("Retry run", key=f"retry_{run_id}"):
                api.retry_run(run_id)
                st.rerun()
        if st.button("Refresh", key=f"refresh_{run_id}"):
            st.rerun()

    if not detail.get("memory_enabled"):
        st.info("Memory disabled for this run — no past context was retrieved.")
    elif detail.get("matched_memory_ids"):
        st.caption(f"Matched scoped memory IDs: `{', '.join(m[:8] for m in detail['matched_memory_ids'])}`")

    if detail.get("active_review_id"):
        st.warning("This run is paused waiting for human review. Open Review inbox to inspect and decide.")

    if detail.get("final_result"):
        st.markdown("### Final result")
        st.success(detail["final_result"])
    elif detail.get("error_summary"):
        error_notice(detail["error_summary"], "Inspect the trace below or retry if eligible.")

    if detail.get("plan"):
        with st.expander("Supervisor bounded plan", expanded=True):
            st.json(detail["plan"])

    st.markdown("### Tool invocations")
    render_tool_call_details(detail.get("tool_invocations", []))

    st.markdown("### Trace timeline")
    render_run_timeline(events)

    if detail["status"] in ("queued", "running"):
        if st.checkbox("Auto-refresh active run", value=True):
            time.sleep(poll_interval)
            st.rerun()


def _render_reviews() -> None:
    st.header("Review inbox")
    state_filter = st.selectbox("Show reviews", ["pending", "decided", "all"])
    try:
        items = api.list_reviews(state_filter)
    except ApiClientError as exc:
        error_notice(str(exc))
        return

    if not items:
        st.info("No review items in this view.")
        return

    def handle_decision(review_id: str, action: str, note: str, edited: str | None) -> None:
        try:
            api.submit_review_decision(
                review_id,
                {"action": action, "reviewer_note": note, "edited_instructions": edited},
                idempotency_key=str(uuid.uuid4()),
            )
            st.success(f"Recorded '{action}' and scheduled checkpoint resume.")
            st.rerun()
        except ApiClientError as exc:
            error_notice(str(exc))

    for item in items:
        with st.container(border=True):
            st.caption(f"Run `{item['run_id']}` · Review `{item['id']}` · State `{item['state']}`")
            render_review_decision_panel(item, handle_decision)


def _render_memory() -> None:
    st.header("Memory")
    st.caption("Scoped long-term memory stored in PostgreSQL and indexed in ChromaDB. Secrets and hidden reasoning are blocked.")

    col1, col2 = st.columns([1, 2])
    scope = col1.text_input("Filter scope ('all' for all)", value="default")
    query = col2.text_input("Search content", value="")

    with st.expander("Save new memory note", expanded=False):
        with st.form("add_memory"):
            m_scope = st.text_input("Scope", value="default")
            m_cat = st.selectbox("Category", ["knowledge", "preference", "episodic"])
            m_content = st.text_area("Content", max_chars=2000)
            if st.form_submit_button("Save memory"):
                try:
                    api.create_memory({"scope": m_scope, "category": m_cat, "content": m_content})
                    st.success("Memory saved.")
                    st.rerun()
                except ApiClientError as exc:
                    error_notice(str(exc))

    try:
        items = api.list_memory(scope=scope or "all", q=query)
    except ApiClientError as exc:
        error_notice(str(exc))
        return

    if not items:
        st.info("No saved memory items match this scope/search.")
    else:
        for item in items:
            with st.container(border=True):
                st.write(item["content"])
                st.caption(
                    f"ID `{item['id'][:8]}` · Scope `{item['scope']}` · Category `{item['category']}` · "
                    f"Vector sync `{item['vector_sync_state']}` · Source run `{item.get('source_run_id') or 'manual'}`"
                )
                if st.button(f"Delete '{item['id'][:8]}'", key=f"del_{item['id']}"):
                    try:
                        api.delete_memory(item["id"])
                        st.rerun()
                    except ApiClientError as exc:
                        error_notice(str(exc))

    if scope and scope != "all":
        st.divider()
        st.markdown(f"#### Clear scope `{scope}`")
        confirm = st.checkbox(f"I confirm deleting all memory items in scope '{scope}'", key="confirm_clear")
        if st.button(f"Clear scope '{scope}'", disabled=not confirm):
            try:
                res = api.clear_memory_scope(scope)
                st.success(f"Deleted {res.get('deleted_count', 0)} item(s) from scope '{scope}'.")
                st.rerun()
            except ApiClientError as exc:
                error_notice(str(exc))


def _render_settings() -> None:
    st.header("Settings")
    st.caption("Provider keys are configured strictly via environment variables outside the UI.")
    try:
        cfg = api.settings()
        health = api.health()
    except ApiClientError as exc:
        error_notice(str(exc))
        return

    st.subheader("Dependency health")
    for dep, info in health.get("dependencies", {}).items():
        st.markdown(f"- **{dep}**: `{info['status']}` — {info['detail']}")

    st.subheader("Model providers")
    for name, info in cfg.get("providers", {}).items():
        provider_status_card(name, info)

    st.subheader("Allowlisted safe tools")
    for tool in cfg.get("tools", []):
        st.markdown(f"- `{tool['name']}` ({tool['risk_level']} risk): {tool['description']}")

    st.subheader("Configured run budgets")
    st.json(cfg.get("budgets", {}))


if st.session_state.page == "New task":
    _render_new_task()
elif st.session_state.page == "Runs":
    _render_runs()
elif st.session_state.page == "Review inbox":
    _render_reviews()
elif st.session_state.page == "Memory":
    _render_memory()
else:
    _render_settings()
