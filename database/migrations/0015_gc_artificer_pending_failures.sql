CREATE TABLE IF NOT EXISTS gc_artificer_pending_failures (
  session_id text PRIMARY KEY,
  character_id uuid NOT NULL,
  actor_id bigint NULL,
  recipe_id text NOT NULL,
  definition_id text NOT NULL,
  costs jsonb NOT NULL,
  hint text NOT NULL,
  abort_reason text NOT NULL,
  animarium jsonb NULL,
  client_result jsonb NOT NULL,
  created_at_ms bigint NOT NULL,
  settled_at_ms bigint NULL,
  operation_id uuid NOT NULL
);

CREATE INDEX IF NOT EXISTS gc_artificer_pending_failures_char_idx
ON gc_artificer_pending_failures (character_id, created_at_ms)
WHERE settled_at_ms IS NULL;
