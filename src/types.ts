export type RunStatus =
  | 'queued'
  | 'running'
  | 'waiting_for_review'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export type ReviewAction = 'approve' | 'edit' | 'reject' | 'retry';

export interface PlanStep {
  step_id: string;
  title: string;
  specialist: 'research_synthesis' | 'task_execution';
  tool_name: string | null;
  tool_args: Record<string, unknown>;
  expected_output: string;
  completion_condition: string;
}

export interface BoundedPlan {
  summary: string;
  steps: PlanStep[];
}

export interface ToolInvocation {
  id: string;
  tool_name: string;
  specialist: string;
  input_summary: string;
  output_summary: string;
  status: 'succeeded' | 'denied' | 'failed' | 'timeout' | 'deduplicated';
  duration_ms: number;
  error_code: string | null;
  idempotency_key: string;
  injection_signals?: string[];
}

export interface RunEvent {
  id: string;
  sequence: number;
  actor: string;
  node: string;
  event_type: string;
  outcome: string;
  summary: string;
  tool_name: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type ProviderName = 'gemini' | 'openai' | 'groq' | 'openrouter';

export interface RunRecord {
  id: string;
  owner_id: string;
  thread_id: string;
  idempotency_key: string | null;
  task: string;
  task_title: string;
  status: RunStatus;
  provider: ProviderName;
  model: string;
  memory_enabled: boolean;
  memory_scope: string;
  simulate_tool_failure: boolean;
  request_unknown_tool: boolean;
  deterministic_mode: boolean;
  fallback_reason?: string | null;
  budgets: RunBudgets;
  plan: BoundedPlan | null;
  matched_memory_ids: string[];
  final_result: string | null;
  error_summary: string | null;
  error_code: string | null;
  checkpoint_id: string | null;
  checkpoint_step_index: number;
  model_calls: number;
  tool_calls: number;
  retry_count: number;
  total_tokens: number | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  tool_invocations: ToolInvocation[];
  step_results: Array<{ step_id: string; title: string; specialist: string; status: string; summary: string }>;
  active_review_id: string | null;
}

export interface ReviewItem {
  id: string;
  run_id: string;
  owner_id: string;
  pause_reason: string;
  reason_code: string;
  context_summary: string;
  proposed_action: string;
  evidence: Record<string, unknown>;
  allowed_actions: ReviewAction[];
  non_overridable: boolean;
  state: 'pending' | 'decided';
  decision: ReviewAction | null;
  reviewer_note: string | null;
  edited_instructions: string | null;
  decision_idempotency_key: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface MemoryItem {
  id: string;
  owner_id: string;
  scope: string;
  category: 'episodic' | 'knowledge' | 'preference';
  content: string;
  source_run_id: string | null;
  vector_sync_state: 'synced' | 'pending_upsert' | 'pending_delete';
  created_at: string;
  deleted_at: string | null;
}

export interface KnowledgeDoc {
  id: string;
  owner_id: string;
  scope: string;
  title: string;
  content: string;
  created_at: string;
}

export interface RunBudgets {
  max_plan_steps: number;
  max_delegation_depth: number;
  max_specialists_per_run: number;
  max_tool_calls_per_run: number;
  max_model_calls_per_run: number;
  max_step_retries: number;
  max_run_duration_seconds: number;
  tool_timeout_seconds: number;
  tool_max_output_chars: number;
}

export interface PublicSettings {
  app_name: string;
  runtime_label: string;
  auth_mode: string;
  default_provider: string;
  default_memory_scope: string;
  providers: Record<
    string,
    { configured: boolean; default_model: string; models?: string[]; reason: string | null }
  >;
  budgets: RunBudgets;
  tools: Array<{
    name: string;
    description: string;
    risk_level: string;
    input_schema: Record<string, string>;
  }>;
}
