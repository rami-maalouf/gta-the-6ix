// the account renews on the sixth at midnight utc. one row per cycle, no player data.
export function billingPeriod(now) {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - (date.getUTCDate() < 6 ? 1 : 0), 6);
}

// 80m requests cost $11.85 after the first million. 750 socket-host hours
// consume about 346k gb-s. leave room for districts before the 400k allowance
// ends and cloudflare bills the first $12.50 duration block.
const maxMessages = 80_000_000 * 20;
const maxHostMs = 750 * 3_600_000;

export class DriveBudget {
  constructor(sql) {
    this.sql = sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS drive_usage (
      period INTEGER PRIMARY KEY, messages INTEGER NOT NULL, host_ms INTEGER NOT NULL
    )`);
  }

  // a district rpc counts as twenty inbound websocket messages. record the
  // aggregate in the same synchronous turn as the admission decision.
  available(now, usage) {
    const period = billingPeriod(now);
    const [row] = usage
      ? this.sql.exec(`INSERT INTO drive_usage (period, messages, host_ms) VALUES (?, ?, ?)
          ON CONFLICT(period) DO UPDATE SET messages = messages + excluded.messages,
            host_ms = host_ms + excluded.host_ms
          RETURNING messages, host_ms`, period, usage.messages + 20 * usage.requests, usage.hostMs).toArray()
      : this.sql.exec("SELECT messages, host_ms FROM drive_usage WHERE period = ?", period).toArray();
    return !row || (row.messages < maxMessages && row.host_ms < maxHostMs);
  }
}

export function presence(env) {
  return env.DISTRICTS.getByName("toronto:presence", { locationHint: "enam" });
}

// a hung presence call must not stall sign-in or let a host run unmetered.
export async function withDeadline(operation, milliseconds = 2500) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error("presence unavailable")), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function multiplayerAvailable(env) {
  try {
    return await withDeadline(presence(env).available());
  } catch {
    // a blocked or unavailable durable object must not prevent a solo launch.
    return false;
  }
}
