/**
 * Runs the real migration in an in-process Postgres (PGlite) with a minimal stand-in
 * for Supabase's auth schema, then checks RLS and the review workflow as each role.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const MENTOR = "00000000-0000-0000-0000-000000000001";
const CAPTAIN = "00000000-0000-0000-0000-000000000002";
const STUDENT = "00000000-0000-0000-0000-000000000003";

let db: PGlite;

/** Run SQL as a signed-in user; returns rows or the error message. */
async function as(uid: string, sql: string, params: unknown[] = []) {
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
    await db.exec("set local role authenticated");
    const res = await db.query(sql, params);
    await db.exec("commit");
    return { rows: res.rows as Record<string, unknown>[], affected: res.affectedRows ?? 0, error: null as string | null };
  } catch (e) {
    await db.exec("rollback");
    return { rows: [], affected: 0, error: (e as Error).message };
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    -- signed up before the migration ran: must be backfilled as mentor
    insert into auth.users (id, email, raw_user_meta_data) values ('${MENTOR}', 'm@x.org', '{"name":"Mia Mentor"}');
  `);
  await db.exec(readFileSync("supabase/migrations/0001_init.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0002_grants.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0003_sections.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0004_game_scores.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0005_part_images.sql", "utf8"));
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${CAPTAIN}', 'c@x.org', '{"name":"Cal Captain"}'),
      ('${STUDENT}', 's@x.org', '{"name":"Sam Student"}');
  `);
  await as(MENTOR, `update profiles set role = 'captain' where id = $1`, [CAPTAIN]);
}, 60_000);

describe("database permissions", () => {
  it("pre-existing account is backfilled as mentor, later sign-ups are students", async () => {
    const { rows } = await db.query<{ id: string; role: string }>("select id, role from public.profiles order by id");
    expect(rows.map((r) => r.role)).toEqual(["mentor", "captain", "student"]);
  });

  it("students cannot edit parts, budget, payments or roles (scenario 12)", async () => {
    const ins = await as(MENTOR, `insert into parts (name, quantity, unit_price) values ('Gear', 2, 10) returning id`);
    const partId = ins.rows[0].id;

    expect((await as(STUDENT, `insert into parts (name) values ('Hack')`)).error).toMatch(/row-level security/);
    expect((await as(STUDENT, `update parts set unit_price = 0 where id = $1`, [partId])).affected).toBe(0);
    expect((await as(STUDENT, `delete from parts where id = $1`, [partId])).affected).toBe(0);
    expect((await as(STUDENT, `update budget_settings set base_budget = 999999`)).affected).toBe(0);
    expect((await as(STUDENT, `select * from budget_settings`)).rows).toHaveLength(0);
    expect((await as(STUDENT, `insert into payments (amount) values (5)`)).error).toMatch(/row-level security/);
    expect((await as(STUDENT, `update profiles set role = 'mentor' where id = $1`, [STUDENT])).affected).toBe(0);
    expect((await as(STUDENT, `select * from parts`)).rows.length).toBeGreaterThan(0); // can still view BOM
  });

  it("game scores: everyone sees them, each person only writes their own", async () => {
    expect((await as(STUDENT, `insert into game_scores (best) values (120)`)).error).toBeNull();
    expect((await as(STUDENT, `insert into game_scores (user_id, best) values ($1, 9999)`, [CAPTAIN])).error).toMatch(/row-level security/);
    expect((await as(CAPTAIN, `update game_scores set best = 0 where user_id = $1`, [STUDENT])).affected).toBe(0);
    expect((await as(CAPTAIN, `select best from game_scores`)).rows).toEqual([{ best: 120 }]);
  });

  it("captains edit parts but cannot delete them or change the budget", async () => {
    const id = (await as(MENTOR, `insert into parts (name) values ('Belt') returning id`)).rows[0].id;
    expect((await as(CAPTAIN, `update parts set quantity = 3 where id = $1`, [id])).affected).toBe(1);
    expect((await as(CAPTAIN, `delete from parts where id = $1`, [id])).affected).toBe(0);
    expect((await as(CAPTAIN, `update budget_settings set base_budget = 1`)).affected).toBe(0);
    expect((await as(MENTOR, `update budget_settings set base_budget = 5000`)).affected).toBe(1);
    expect((await as(CAPTAIN, `insert into payments (part_id, amount) values ($1, 12.5)`, [id])).error).toBeNull();
  });
});

describe("request workflow", () => {
  async function submit(name: string) {
    const r = await as(
      STUDENT,
      `insert into purchase_requests (part_name, quantity, estimated_price, subsystem, preferred_vendor, justification)
       values ($1, 2, 15, 'Intake', 'AndyMark', 'Need spares') returning id`,
      [name],
    );
    expect(r.error).toBeNull();
    return r.rows[0].id as string;
  }

  it("students cannot self-approve", async () => {
    const id = await submit("Roller");
    expect((await as(STUDENT, `select review_request($1, 'approved', '')`, [id])).error).toMatch(/Only captains/);
    expect((await as(STUDENT, `update purchase_requests set status = 'approved' where id = $1`, [id])).affected).toBe(0);
    expect((await as(STUDENT, `insert into purchase_requests (part_name, justification, status) values ('x','y','approved')`)).error)
      .toMatch(/row-level security/);
  });

  it("approving adds the part to the BOM with history (scenario 6)", async () => {
    const id = await submit("Compliant wheel");
    const r = await as(CAPTAIN, `select review_request($1, 'approved', 'ok') as part_id`, [id]);
    expect(r.error).toBeNull();
    const part = (await as(STUDENT, `select * from parts where id = $1`, [r.rows[0].part_id])).rows[0];
    expect(part).toMatchObject({ name: "Compliant wheel", purchasing_status: "Approved", vendor: "AndyMark", requested_by: "Sam Student", approved_by: "Cal Captain" });
    const hist = (await as(STUDENT, `select * from approval_history where request_id = $1`, [id])).rows;
    expect(hist).toHaveLength(1);
    expect(hist[0]).toMatchObject({ decision: "approved", approver_id: CAPTAIN });
    expect((await as(CAPTAIN, `select review_request($1, 'rejected', '')`, [id])).error).toMatch(/already approved/);
  });

  it("rejecting adds no part", async () => {
    const id = await submit("Gold plated bolt");
    const r = await as(MENTOR, `select review_request($1, 'rejected', 'no') as part_id`, [id]);
    expect(r.rows[0].part_id).toBeNull();
    expect((await as(MENTOR, `select count(*)::int as n from parts where name = 'Gold plated bolt'`)).rows[0].n).toBe(0);
  });

  it("students only see their own requests", async () => {
    await as(MENTOR, `insert into purchase_requests (part_name, justification) values ('Mentor thing', 'x')`);
    const mine = (await as(STUDENT, `select requester_id from purchase_requests`)).rows;
    expect(mine.every((r) => r.requester_id === STUDENT)).toBe(true);
    expect((await as(CAPTAIN, `select * from purchase_requests where part_name = 'Mentor thing'`)).rows).toHaveLength(1);
  });
});
