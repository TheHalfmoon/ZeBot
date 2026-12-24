// Offline simulator only. One disposable lab wallet per SQLite file.
// No card data, network, checkout tool, issuer adapter or credentials.
import { DatabaseSync } from "node:sqlite";

function amount(n) {
  if (!Number.isSafeInteger(n) || n <= 0 || n > 100_000_000) throw Error("Invalid halalas");
  return n;
}
function id(value) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(value)) throw Error("Invalid ID");
  return value;
}
function time(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw Error("Invalid time");
  return n;
}
export function labWallet(file = ":memory:", now = Date.now) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS lab_card (
      card TEXT PRIMARY KEY, label TEXT NOT NULL, balance INTEGER NOT NULL CHECK(balance>=0),
      frozen INTEGER NOT NULL CHECK(frozen IN (0,1))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS lab_credit (
      ref TEXT PRIMARY KEY, card TEXT NOT NULL REFERENCES lab_card(card), amount INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS lab_ticket (
      task TEXT PRIMARY KEY, card TEXT NOT NULL REFERENCES lab_card(card), bot TEXT NOT NULL, merchant TEXT NOT NULL,
      event TEXT NOT NULL, zone TEXT NOT NULL, cap INTEGER NOT NULL,
      start INTEGER NOT NULL, expiry INTEGER NOT NULL, state TEXT NOT NULL,
      total INTEGER, receipt TEXT UNIQUE
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS lab_active_event_v2 ON lab_ticket(event)
      WHERE state IN ('armed','needs-user','simulated');
  `);
  const read = card => db.prepare("SELECT * FROM lab_card WHERE card=?").get(id(card));
  const find = key => db.prepare("SELECT * FROM lab_ticket WHERE task=?").get(id(key));
  function atomic(f) {
    db.exec("BEGIN IMMEDIATE");
    try { const result = f(); db.exec("COMMIT"); return result; }
    catch (e) { db.exec("ROLLBACK"); throw e; }
  }
  function cancel(task, state = "cancelled") {
    const row = find(task);
    if (!row || !["armed","needs-user"].includes(row.state)) return false;
    db.prepare("UPDATE lab_card SET balance=balance+? WHERE card=?").run(row.cap,row.card);
    db.prepare("UPDATE lab_ticket SET state=? WHERE task=?").run(state,task);
    return true;
  }
  return {
    // Owner-only setup for a simulated funded card. No auto-reload.
    addCard(card, label, halalas = 0) {
      if (!/^demo-[a-z][a-z0-9-]{0,30}$/.test(id(card)) ||
          typeof label !== "string" || !label.trim() || label.length > 40) throw Error("Use a demo alias");
      db.prepare("INSERT INTO lab_card VALUES(?,?,?,0)").run(card,label,halalas === 0 ? 0 : amount(halalas));
    },
    cards: () => db.prepare("SELECT * FROM lab_card ORDER BY card").all(),
    topUp(card, halalas, reference) {
      atomic(() => {
        const n = amount(halalas);
        db.prepare("INSERT INTO lab_credit VALUES(?,?,?)").run(id(reference),id(card),n);
        const credit = db.prepare("UPDATE lab_card SET balance=balance+? WHERE card=? AND frozen=0 AND balance+(SELECT coalesce(sum(cap),0) FROM lab_ticket WHERE card=lab_card.card AND state IN ('armed','needs-user'))<=?")
          .run(n,card,1_000_000_000 - n);
        if (!credit.changes) throw Error("Cannot credit card");
      });
    },
    arm(m) {
      return atomic(() => {
        const cap = amount(m.cap);
        if (time(m.start) >= time(m.expiry) || m.expiry <= time(now()) ||
            m.currency !== "SAR" || m.quantity !== 1) throw Error("Invalid mandate");
        const changed = db.prepare("UPDATE lab_card SET balance=balance-? WHERE card=? AND frozen=0 AND balance>=?").run(cap,id(m.card),cap);
        if (!changed.changes) throw Error("Frozen or insufficient funds");
        db.prepare("INSERT INTO lab_ticket VALUES(?,?,?,?,?,?,?,?,?,'armed',NULL,NULL)")
          .run(id(m.task),m.card,id(m.bot),id(m.merchant),id(m.event),id(m.zone),cap,m.start,m.expiry);
      });
    },
    // Only a trusted scheduler and normalized merchant fixture call this.
    offer(task, actor, q) {
      return atomic(() => {
        const row = find(task);
        if (!row || row.bot !== actor) return "denied";
        if (!["armed","needs-user"].includes(row.state)) return row.state;
        const t = time(now());
        if (t >= row.expiry) { cancel(task,"expired"); return "expired"; }
        if (row.state === "needs-user") return "needs-user";
        if (read(row.card).frozen || t < row.start || q.merchant !== row.merchant ||
            q.event !== row.event || q.zone !== row.zone || q.quantity !== 1 ||
            q.currency !== "SAR" || q.available !== true || q.extras !== false ||
            q.recurring !== false || q.primarySale !== true || time(q.validUntil) <= t ||
            amount(q.allIn) > row.cap) return "denied";
        if (q.challenge !== false) {
          db.prepare("UPDATE lab_ticket SET state='needs-user' WHERE task=?").run(task);
          return "needs-user";
        }
        db.prepare("UPDATE lab_ticket SET state='simulated',total=?,receipt=? WHERE task=?")
          .run(q.allIn,"demo-"+task,task);
        db.prepare("UPDATE lab_card SET balance=balance+? WHERE card=?").run(row.cap-q.allIn,row.card);
        return "simulated";
      });
    },
    cancel: task => atomic(() => cancel(task)),
    expire() {
      return atomic(() => {
        const expired = db.prepare("SELECT task FROM lab_ticket WHERE state IN ('armed','needs-user') AND expiry<=?").all(time(now()));
        for (const item of expired) cancel(item.task,"expired");
        return expired.length;
      });
    },
    freeze(card) {
      atomic(() => {
        db.prepare("UPDATE lab_card SET frozen=1 WHERE card=?").run(id(card));
        for (const item of db.prepare("SELECT task FROM lab_ticket WHERE state IN ('armed','needs-user') AND card=?").all(card)) cancel(item.task);
      });
    },
    unfreeze(card) {
      db.prepare("UPDATE lab_card SET frozen=0 WHERE card=?").run(id(card));
    },
    status: read, ticket: find, close: () => db.close(),
  };
}
