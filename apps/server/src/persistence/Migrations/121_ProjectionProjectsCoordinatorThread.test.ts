import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../Migrations.ts";

it.layer(NodeSqliteClient.layer({ filename: ":memory:" }))(
  "121_ProjectionProjectsCoordinatorThread",
  (it) => {
    it.effect("preserves existing projects with a nullable coordinator pointer", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* runMigrations({ toMigrationInclusive: 120 });
        yield* sql`
          INSERT INTO projection_projects
            (project_id, title, workspace_root, scripts_json, created_at, updated_at)
          VALUES ('existing', 'repo', '/tmp/repo', '[]', '2026-10-01', '2026-10-01')
        `;
        yield* runMigrations();
        assert.deepStrictEqual(
          yield* sql`SELECT project_id, coordinator_thread_id FROM projection_projects`,
          [{ project_id: "existing", coordinator_thread_id: null }],
        );
      }),
    );
  },
);
