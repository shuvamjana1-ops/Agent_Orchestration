# Product Design: Agent Orchestration System

## 1. Experience principles

- **Show the work:** users can see which stage is running, what was delegated, and which tools ran.
- **Keep control clear:** approval is a deliberate, informed action with its consequences visible.
- **Make memory legible:** the user can tell what was remembered, why it was retrieved, and how to remove it.
- **Report state honestly:** queued, running, waiting for review, failed, and complete look and read differently.
- **Start simple:** Streamlit is the MVP client; service boundaries allow a React client later.

## 2. Information architecture

1. **New task** — task input, memory on/off, optional provider/model choice, submit.
2. **Runs** — recent runs with status, created time, short task, and duration.
3. **Run detail** — final answer or current state, plan, agent work, tool trace, and review status.
4. **Review inbox** — items needing a human decision, with context and actions.
5. **Memory** — searchable list of saved items, source and scope, inspect/delete controls, and clear-memory action.
6. **Settings** — provider availability/model defaults and safe tool configuration; secrets are configured outside the UI for MVP.

## 3. Key screens and behaviors

### New task

- A large task field with a brief explanation that external actions may require review.
- Memory toggle defaults on only if the user has enabled memory; show which memory scope is active.
- Submit creates a run and immediately navigates to Run detail.
- If required provider configuration is missing, display the missing setup item without exposing secret values.

### Runs list

- Each row/card shows a concise task title, status badge, start time, and duration or “in progress”.
- Filters: all, active, waiting for review, complete/failed.
- Selecting an item opens its run detail. Do not display sensitive prompt content in broad list views.

### Run detail and trace

- Header: task title, status, start time, and safe actions such as cancel or retry when valid.
- Progress timeline: classify, plan, delegate, execute, validate, review/finalize. Collapse verbose details by default.
- Each event identifies supervisor, specialist, tool, or reviewer; includes a short summary, timestamp, and success/failure state.
- Tool input/output is redacted or summarized where it may contain sensitive data.
- Final result is visually distinct from intermediate agent drafts. Failed runs show the cause and available recovery action.
- Refresh status through periodic API polling in Streamlit MVP; use server-sent events or websockets if later justified.

### Review inbox and approval panel

- Show why the run paused at the top, followed by the relevant plan, outputs, and tool request.
- Present clear actions: **Approve and continue**, **Edit instructions**, **Reject**, and **Retry step** when applicable.
- Require confirmation for approvals that authorize a side-effecting action. MVP tools should not contain such actions.
- Capture an optional reviewer note. After a decision, show the resulting run state and decision in the trace.
- Never offer “approve” if the request is blocked by a non-overridable policy or the run has expired.

### Memory

- Show memory text, category, source run, creation date, and access scope.
- Allow item deletion and clear-all with a confirmation that names the scope being cleared.
- Include “memory disabled for this run” where relevant, so users understand why no past context was retrieved.
- Show matched memory sources in run detail as short references; do not present retrieval scores as certainty.

## 4. Visual language

- Use a calm, neutral workspace with a single accent color for primary actions.
- Status colors: queued (neutral), running (blue), waiting for review (amber), succeeded (green), failed (red), cancelled (muted).
- Do not rely on color alone; pair badges with text and icons/labels.
- Use monospace only for IDs, tool names, and technical metadata. Keep task text and decisions readable.
- Keep advanced trace details expandable so the main result stays easy to scan.

## 5. Interaction and accessibility

- Keyboard-operable forms and review actions; visible focus state and semantic labels.
- Confirm destructive memory deletion and cancellation, but make safe navigation and inspection immediate.
- Show loading, empty, error, and offline states for each major view.
- Keep buttons labeled with the outcome (“Approve and continue”) instead of ambiguous labels (“OK”).
- Make text contrast readable and use status text in addition to color.

## 6. Component inventory

- `StatusBadge(status)`
- `RunCard(run)`
- `RunTimeline(events)`
- `AgentEventCard(event)`
- `ToolCallDetails(tool_event)`
- `ReviewDecisionPanel(review_item)`
- `MemoryItem(item)`
- `ErrorNotice(message, recovery_action)`
- `ProviderStatus(provider)`

## 7. MVP boundaries

Build with Streamlit pages or navigation for New Task, Runs, Reviews, and Memory. Keep all orchestration and data access behind the backend API; Streamlit must not connect directly to PostgreSQL, Redis, or ChromaDB. A later React client should consume the same API and reuse the same product states and approval semantics.
