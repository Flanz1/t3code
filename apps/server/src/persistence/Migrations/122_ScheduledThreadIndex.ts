import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  // Only active threads a scheduled task started, so the shell index finds them without parsing
  // every payload. ProjectionStore.listActiveShellIndex repeats this WHERE exactly; SQLite uses a
  // partial index only for a query that states its terms.
  yield* sql`
    CREATE INDEX IF NOT EXISTS orchestration_v2_projection_threads_scheduled_idx
    ON orchestration_v2_projection_threads(thread_id)
    WHERE deleted_at IS NULL
      AND archived_at IS NULL
      AND CASE WHEN json_valid(payload_json) THEN json_type(payload_json, '$.scheduledTaskId') END = 'text'
  `;
});
