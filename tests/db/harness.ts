// Database authorisation harness. Runs only against the disposable local Supabase stack
// (`supabase start`), and every scenario runs in a transaction that is rolled back.
import postgres from "postgres";

const url =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const target = URL.parse(url);
if (
  !target ||
  !["127.0.0.1", "localhost"].includes(target.hostname) ||
  target.port !== "54322"
)
  throw new Error(
    "The database tests only run against the local Supabase stack on 127.0.0.1:54322.",
  );

export const sql = postgres(url, { max: 1, onnotice: () => {} });

class Rollback extends Error {}

export type Tx = postgres.TransactionSql;
export type Ids = Record<
  "founder" | "alice" | "bob" | "carol" | "dave" | "erin",
  string
>;

/** Fabricated people only. */
export const ids: Ids = {
  founder: "00000000-0000-4000-8000-000000000001",
  alice: "00000000-0000-4000-8000-00000000000a",
  bob: "00000000-0000-4000-8000-00000000000b",
  carol: "00000000-0000-4000-8000-00000000000c", // invited, not yet active
  dave: "00000000-0000-4000-8000-00000000000d", // suspended
  erin: "00000000-0000-4000-8000-00000000000e",
};

async function seed(tx: Tx) {
  const people: [keyof Ids, string, string, string][] = [
    ["founder", "joris", "Joris Founder", "active"],
    ["alice", "alice", "Alice Example", "active"],
    ["bob", "bob.example", "Bob Example", "active"],
    ["carol", "", "Carol Example", "invited"],
    ["dave", "dave", "Dave Example", "suspended"],
    ["erin", "erin", "Erin Example", "active"],
  ];
  for (const [key, handle, name, status] of people) {
    await tx`insert into auth.users (id, email, aud, role) values (${ids[key]}, ${key + "@example.test"}, 'authenticated', 'authenticated')`;
    if (key === "founder")
      await tx`insert into public.members (id, number, status, designation) values (${ids[key]}, 1, ${status}, 'founder')`;
    else
      await tx`insert into public.members (id, status) values (${ids[key]}, ${status})`;
    await tx`insert into public.profiles (member_id, first_name, last_name, handle, communities, currently)
      values (${ids[key]}, ${name.split(" ")[0]}, ${name.split(" ")[1]}, ${handle || null}, ${key === "alice" || key === "bob" ? ["founders"] : ["artists"]}, ${"Working on " + name})`;
    await tx`insert into public.member_settings (member_id) values (${ids[key]})`;
  }
  await tx`grant circles_web to postgres`;
  // Closed at launch; one test below checks that.
  await tx`update private.settings set value = 'true' where key = 'concierge'`;
}

/** Runs fn in a rolled-back transaction with the fixtures in place. */
export async function scenario(fn: (tx: Tx) => Promise<void>) {
  await sql
    .begin(async (tx) => {
      await seed(tx);
      await fn(tx);
      throw new Rollback();
    })
    .catch((error) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

/** Runs queries as a signed-in member: role authenticated with their JWT claims. */
export async function as<T>(
  tx: Tx,
  who: keyof Ids | { id: string } | null,
  fn: () => Promise<T>,
): Promise<T> {
  await tx`reset role`;
  if (who) {
    const sub = typeof who === "string" ? ids[who] : who.id;
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub, role: "authenticated" })}, true)`;
    await tx`set local role authenticated`;
  } else {
    await tx`select set_config('request.jwt.claims', '{"role":"anon"}', true)`;
    await tx`set local role anon`;
  }
  try {
    await tx`savepoint step`;
    const result = await fn();
    await tx`release savepoint step`;
    return result;
  } catch (error) {
    await tx`rollback to savepoint step`;
    throw error;
  } finally {
    await tx`reset role`;
  }
}

/** Runs queries as the dashboard's server role, optionally with a verified staff identity. */
export async function asStaff<T>(
  tx: Tx,
  actor: string | null,
  fn: () => Promise<T>,
): Promise<T> {
  await tx`reset role`;
  await tx`select set_config('circles.actor', ${actor ?? ""}, true)`;
  await tx`set local role circles_web`;
  try {
    await tx`savepoint step`;
    const result = await fn();
    await tx`release savepoint step`;
    return result;
  } catch (error) {
    await tx`rollback to savepoint step`;
    throw error;
  } finally {
    await tx`reset role`;
  }
}

export async function rejects(promise: Promise<unknown>, pattern: RegExp) {
  try {
    await promise;
  } catch (error) {
    const message = (error as Error).message;
    if (!pattern.test(message))
      throw new Error(`Expected ${pattern}, got: ${message}`);
    return;
  }
  throw new Error(`Expected a rejection matching ${pattern}`);
}
