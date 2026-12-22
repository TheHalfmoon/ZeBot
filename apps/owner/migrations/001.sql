-- W05 durable owner and journal, schema version 1.
-- Tables follow the normative v1 physical model in docs/zebot/master-plan-v2/contracts.md.
-- Additional columns and tables hold continuity, cancellation and recovery state.

CREATE TABLE workspace (
  id TEXT PRIMARY KEY,
  ownerKey TEXT NOT NULL,
  epoch INTEGER NOT NULL CHECK (epoch >= 0),
  seq INTEGER NOT NULL CHECK (seq >= 0),
  fence INTEGER NOT NULL CHECK (fence >= 0),
  schemaVersion INTEGER NOT NULL,
  keyVersion INTEGER NOT NULL,
  stopGeneration INTEGER NOT NULL CHECK (stopGeneration >= 0),
  profile TEXT NOT NULL,
  highWaterTime INTEGER NOT NULL CHECK (highWaterTime >= 0),
  authoritySeq INTEGER NOT NULL CHECK (authoritySeq >= 0),
  admission INTEGER NOT NULL CHECK (admission IN (0, 1)),
  storageMode TEXT NOT NULL CHECK (storageMode = 'synthetic')
);

CREATE TABLE member (
  subject TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  keyRef TEXT NOT NULL,
  authEpoch INTEGER NOT NULL,
  revokedAt INTEGER
);

CREATE TABLE device (
  id TEXT PRIMARY KEY,
  keyHash TEXT NOT NULL UNIQUE,
  binding TEXT NOT NULL,
  seat TEXT NOT NULL,
  platform TEXT NOT NULL,
  epoch INTEGER NOT NULL,
  consent TEXT NOT NULL,
  lastSeen INTEGER,
  state TEXT NOT NULL
);

CREATE TABLE bot (
  id TEXT NOT NULL,
  version INTEGER NOT NULL,
  parent TEXT,
  profile TEXT NOT NULL,
  personaRef TEXT,
  permissionSet TEXT NOT NULL,
  state TEXT NOT NULL,
  PRIMARY KEY (id, version)
);

CREATE TABLE profile (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  capabilities TEXT NOT NULL,
  secretRef TEXT,
  fallbackSet TEXT NOT NULL,
  revision INTEGER NOT NULL
);

CREATE TABLE thread (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  acl TEXT NOT NULL,
  lastSeq INTEGER NOT NULL
);

CREATE TABLE message (
  id TEXT PRIMARY KEY,
  thread TEXT NOT NULL REFERENCES thread(id),
  run TEXT,
  author TEXT NOT NULL,
  locale TEXT NOT NULL,
  contentRef TEXT NOT NULL,
  revision INTEGER NOT NULL,
  supersedes TEXT
);

CREATE TABLE run (
  id TEXT PRIMARY KEY,
  thread TEXT,
  bot TEXT,
  botVersion INTEGER,
  principal TEXT NOT NULL,
  parent TEXT,
  rev INTEGER NOT NULL,
  epoch INTEGER NOT NULL,
  stopGen INTEGER NOT NULL,
  state TEXT NOT NULL,
  deadline INTEGER
);
CREATE INDEX run_state ON run(state);

CREATE TABLE command (
  id TEXT NOT NULL,
  principal TEXT NOT NULL,
  digest TEXT NOT NULL,
  replyRef TEXT NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (principal, id)
);

CREATE TABLE inbox (
  principal TEXT NOT NULL,
  channel TEXT NOT NULL,
  originalId TEXT NOT NULL,
  digest TEXT NOT NULL,
  run TEXT NOT NULL REFERENCES run(id),
  PRIMARY KEY (principal, channel, originalId)
);

CREATE TABLE event (
  seq INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  run TEXT,
  rev INTEGER NOT NULL,
  kind TEXT NOT NULL,
  cause TEXT,
  at INTEGER NOT NULL,
  payloadRef TEXT,
  hash TEXT NOT NULL,
  prevHash TEXT NOT NULL
);

CREATE TRIGGER event_no_update BEFORE UPDATE ON event
BEGIN
  SELECT RAISE(ABORT, 'event journal is append-only');
END;

CREATE TRIGGER event_no_delete BEFORE DELETE ON event
BEGIN
  SELECT RAISE(ABORT, 'event journal is append-only');
END;

CREATE TABLE decision (
  id TEXT PRIMARY KEY,
  run TEXT NOT NULL REFERENCES run(id),
  step TEXT NOT NULL,
  rev INTEGER NOT NULL,
  actionHash TEXT NOT NULL,
  epoch INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  state TEXT NOT NULL,
  approver TEXT,
  UNIQUE (run, step, rev)
);

CREATE TABLE grantRow (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  scopeRef TEXT NOT NULL,
  version INTEGER NOT NULL,
  device TEXT NOT NULL,
  expires INTEGER NOT NULL,
  revokedAt INTEGER
);
CREATE INDEX grantRow_subject_version ON grantRow(subject, version);

CREATE TABLE effect (
  id TEXT PRIMARY KEY,
  run TEXT NOT NULL REFERENCES run(id),
  step TEXT NOT NULL,
  rev INTEGER NOT NULL,
  businessKey TEXT NOT NULL,
  executor TEXT NOT NULL,
  generation INTEGER NOT NULL,
  actionHash TEXT NOT NULL,
  grantRef TEXT REFERENCES grantRow(id),
  state TEXT NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'action',
  compensates TEXT REFERENCES effect(id),
  approval TEXT,
  UNIQUE (run, step, rev)
);
CREATE UNIQUE INDEX effect_active_business_key ON effect(businessKey)
  WHERE state IN ('reserved', 'sent', 'received', 'held', 'settled') AND kind = 'action';
CREATE UNIQUE INDEX effect_compensation_once ON effect(compensates)
  WHERE kind = 'compensation' AND NOT (state = 'cancelled' AND attempt = 0);
CREATE INDEX effect_state ON effect(state);

CREATE TABLE outbox (
  effect TEXT PRIMARY KEY REFERENCES effect(id),
  due INTEGER NOT NULL,
  claimUntil INTEGER,
  attempt INTEGER NOT NULL,
  priority INTEGER NOT NULL,
  stopGen INTEGER NOT NULL
);
CREATE INDEX outbox_due_priority ON outbox(due, priority);

CREATE TABLE receipt (
  effect TEXT NOT NULL REFERENCES effect(id),
  attempt INTEGER NOT NULL,
  source TEXT NOT NULL,
  receiptRef TEXT NOT NULL,
  digest TEXT NOT NULL,
  disposition TEXT NOT NULL,
  PRIMARY KEY (effect, attempt, source)
);
CREATE INDEX receipt_effect_attempt ON receipt(effect, attempt);

CREATE TRIGGER receipt_no_delete BEFORE DELETE ON receipt
BEGIN
  SELECT RAISE(ABORT, 'receipts are retained');
END;

CREATE TABLE verification (
  effect TEXT NOT NULL REFERENCES effect(id),
  reader TEXT NOT NULL,
  expectedHash TEXT NOT NULL,
  observedHash TEXT,
  state TEXT NOT NULL,
  evidenceRef TEXT,
  PRIMARY KEY (effect, reader)
);

CREATE TABLE seatLock (
  resource TEXT PRIMARY KEY,
  effect TEXT NOT NULL REFERENCES effect(id),
  generation INTEGER NOT NULL,
  deadline INTEGER NOT NULL
);

CREATE TABLE schedule (
  id TEXT PRIMARY KEY,
  ownerKey TEXT NOT NULL,
  zone TEXT NOT NULL,
  wallRule TEXT NOT NULL,
  start INTEGER NOT NULL,
  "end" INTEGER,
  missedPolicy TEXT NOT NULL,
  next INTEGER,
  grantRef TEXT,
  epoch INTEGER NOT NULL,
  state TEXT NOT NULL
);

CREATE TABLE occurrence (
  schedule TEXT NOT NULL,
  slot TEXT NOT NULL,
  run TEXT,
  state TEXT NOT NULL,
  dueAt INTEGER NOT NULL,
  deadline INTEGER NOT NULL,
  epoch INTEGER NOT NULL,
  ownerKey TEXT NOT NULL,
  zone TEXT NOT NULL,
  localTime TEXT NOT NULL,
  PRIMARY KEY (schedule, slot)
);

CREATE TABLE handover (
  epoch INTEGER PRIMARY KEY,
  fromKey TEXT NOT NULL,
  toKey TEXT NOT NULL,
  seq INTEGER NOT NULL,
  checkpointHash TEXT NOT NULL,
  proofRef TEXT,
  phase TEXT NOT NULL
);

CREATE TABLE connection (
  id TEXT PRIMARY KEY,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  scopeHash TEXT NOT NULL,
  schemaHash TEXT NOT NULL,
  keyRef TEXT,
  version INTEGER NOT NULL,
  state TEXT NOT NULL
);

CREATE TABLE operation (
  connection TEXT NOT NULL REFERENCES connection(id),
  version INTEGER NOT NULL,
  opKey TEXT NOT NULL,
  schemaRef TEXT NOT NULL,
  risk TEXT NOT NULL,
  verifier TEXT NOT NULL,
  PRIMARY KEY (connection, version, opKey)
);

CREATE TABLE artifact (
  id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  digest TEXT NOT NULL,
  mediaType TEXT NOT NULL,
  acl TEXT NOT NULL,
  blobRef TEXT NOT NULL,
  PRIMARY KEY (id, revision)
);

CREATE TABLE fact (
  id TEXT PRIMARY KEY,
  namespace TEXT NOT NULL,
  subject TEXT NOT NULL,
  source TEXT NOT NULL,
  itemKey TEXT NOT NULL,
  validFrom INTEGER NOT NULL,
  validTo INTEGER,
  acl TEXT NOT NULL,
  supersedes TEXT
);
CREATE INDEX fact_namespace_validity ON fact(namespace, validFrom, validTo);

CREATE TABLE tombstone (
  object TEXT NOT NULL,
  version INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  reason TEXT NOT NULL,
  PRIMARY KEY (object, version)
);

CREATE TABLE workflow (
  id TEXT NOT NULL,
  version INTEGER NOT NULL,
  graphRef TEXT NOT NULL,
  grants TEXT NOT NULL,
  state TEXT NOT NULL,
  PRIMARY KEY (id, version)
);

CREATE TABLE trial (
  id TEXT PRIMARY KEY,
  candidateHash TEXT NOT NULL,
  evaluatorHash TEXT NOT NULL,
  datasetHash TEXT NOT NULL,
  seed INTEGER NOT NULL,
  cost INTEGER NOT NULL,
  reportRef TEXT
);

CREATE TABLE budget (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  period TEXT NOT NULL,
  currency TEXT NOT NULL,
  cap INTEGER NOT NULL CHECK (cap >= 0),
  held INTEGER NOT NULL CHECK (held >= 0),
  spent INTEGER NOT NULL CHECK (spent >= 0)
);

CREATE TABLE reservation (
  effect TEXT NOT NULL REFERENCES effect(id),
  budget TEXT NOT NULL REFERENCES budget(id),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  status TEXT NOT NULL,
  PRIMARY KEY (effect, budget)
);

CREATE TABLE card (
  id TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  issuer TEXT NOT NULL,
  instrumentRef TEXT NOT NULL,
  tokenRef TEXT,
  capRef TEXT,
  currency TEXT NOT NULL,
  state TEXT NOT NULL,
  UNIQUE (issuer, instrumentRef)
);

CREATE TABLE mandate (
  id TEXT PRIMARY KEY,
  card TEXT NOT NULL REFERENCES card(id),
  bot TEXT NOT NULL,
  run TEXT NOT NULL,
  termsHash TEXT NOT NULL,
  maxTotal INTEGER NOT NULL,
  "end" INTEGER NOT NULL,
  state TEXT NOT NULL
);

CREATE TABLE purchase (
  intent TEXT NOT NULL UNIQUE,
  mandate TEXT NOT NULL REFERENCES mandate(id),
  offer TEXT NOT NULL,
  effect TEXT NOT NULL UNIQUE REFERENCES effect(id),
  issuerRef TEXT,
  orderRef TEXT,
  state TEXT NOT NULL
);

CREATE TABLE posting (
  id TEXT PRIMARY KEY,
  intent TEXT NOT NULL,
  issuer TEXT NOT NULL,
  externalEvent TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  evidenceRef TEXT,
  UNIQUE (issuer, externalEvent)
);

CREATE TABLE notification (
  id TEXT PRIMARY KEY,
  recipient TEXT NOT NULL,
  cause TEXT NOT NULL,
  class TEXT NOT NULL,
  deliveredAt INTEGER,
  UNIQUE (recipient, cause, class)
);

CREATE TABLE derived (
  source TEXT NOT NULL,
  output TEXT NOT NULL,
  version INTEGER NOT NULL,
  scope TEXT NOT NULL,
  PRIMARY KEY (source, output, version)
);

CREATE TABLE replica (
  id TEXT PRIMARY KEY,
  keyHash TEXT NOT NULL,
  acknowledgedDeletionSeq INTEGER NOT NULL,
  leaseEnd INTEGER,
  state TEXT NOT NULL
);

CREATE TABLE purge (
  object TEXT NOT NULL,
  replica TEXT NOT NULL,
  deletionSeq INTEGER NOT NULL,
  phase TEXT NOT NULL,
  PRIMARY KEY (object, replica, deletionSeq)
);

CREATE TABLE arming (
  schedule TEXT NOT NULL,
  rev INTEGER NOT NULL,
  preparationHash TEXT NOT NULL,
  prepareUntil INTEGER NOT NULL,
  activationId TEXT UNIQUE,
  status TEXT NOT NULL,
  PRIMARY KEY (schedule, rev)
);

-- Permanent consumed-key record for settled purchases, retained after refund.
CREATE TABLE consumedKey (
  businessKey TEXT PRIMARY KEY,
  effect TEXT NOT NULL,
  consumedAt INTEGER NOT NULL
);

-- Separate approval for compensation. The approver is recorded independently
-- of the compensation request and must differ from the requesting principal.
CREATE TABLE compensationApproval (
  id TEXT PRIMARY KEY,
  effect TEXT NOT NULL REFERENCES effect(id),
  approver TEXT NOT NULL,
  requester TEXT NOT NULL,
  profile TEXT NOT NULL,
  expires INTEGER NOT NULL,
  usedBy TEXT,
  createdAt INTEGER NOT NULL
);

-- Durable checkpoint of the W04 policy gate, restored on every owner start.
CREATE TABLE policyCheckpoint (
  id TEXT PRIMARY KEY,
  checkpoint TEXT NOT NULL,
  savedAt INTEGER NOT NULL
);

-- Incremental multiset accumulator of the authority state. Triggers keep one
-- row per authority table, so a mutation does not rehash the whole history.
CREATE TABLE authorityAccumulator (
  name TEXT PRIMARY KEY,
  acc0 TEXT NOT NULL,
  acc1 TEXT NOT NULL,
  acc2 TEXT NOT NULL,
  acc3 TEXT NOT NULL,
  rows INTEGER NOT NULL
);

CREATE TABLE migrationLog (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  appliedAt INTEGER NOT NULL,
  digest TEXT NOT NULL
);
