import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../Migrations.ts";

const SCHEDULED_THREADS = `
  SELECT thread_id FROM orchestration_v2_projection_threads
  WHERE deleted_at IS NULL
    AND archived_at IS NULL
    AND CASE WHEN json_valid(payload_json) THEN json_type(payload_json, '$.scheduledTaskId') END = 'text'
  ORDER BY thread_id
`;

it.layer(NodeSqliteClient.layer({ filename: ":memory:" }))("122_ScheduledThreadIndex", (it) => {
  it.effect("indexes existing active threads a scheduled task started, and only those", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations({ toMigrationInclusive: 121 });
      const insert = (id: string, payload: string, archivedAt: string | null = null) => sql`
        INSERT INTO orchestration_v2_projection_threads (
          thread_id, project_id, title, default_provider, runtime_mode, interaction_mode,
          created_at, updated_at, archived_at, payload_json
        ) VALUES (
          ${id}, 'project-1', ${id}, 'codex', 'full-access', 'default',
          '2026-10-01', '2026-10-01', ${archivedAt}, ${payload}
        )
      `;
      yield* insert("scheduled", JSON.stringify({ scheduledTaskId: "scheduled-task:audit" }));
      yield* insert("own", JSON.stringify({ title: "own" }));
      yield* insert("explicit-null", JSON.stringify({ scheduledTaskId: null }));
      yield* insert("archived", JSON.stringify({ scheduledTaskId: "scheduled-task:audit" }), "x");
      yield* insert("corrupt", "{not json");

      yield* runMigrations();
      // Re-running is a no-op: the migrator records it, and the index is IF NOT EXISTS.
      yield* runMigrations();

      assert.deepStrictEqual(yield* sql.unsafe(SCHEDULED_THREADS), [{ thread_id: "scheduled" }]);
      const plan = (yield* sql.unsafe<{ readonly detail: string }>(
        `EXPLAIN QUERY PLAN ${SCHEDULED_THREADS}`,
      ))
        .map((row) => row.detail)
        .join("\n");
      assert.include(plan, "orchestration_v2_projection_threads_scheduled_idx");
    }),
  );
});
