begin;
-- Live steps for a running agent graph, written outside the worker's transaction so Alerts
-- can show progress while the run is still going. Labels only; no ledger figures.
create table agent_private.progress (
  run_id uuid primary key references agent_private.runs on delete cascade,
  steps jsonb not null default '[]',
  updated_at timestamptz not null default now()
);
commit;
