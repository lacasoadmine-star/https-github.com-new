import { need, isInteger } from './authority.mjs';
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;
const encode = value => JSON.stringify(value);
function ticket(row) { return row ? parse(row.internal_state) : null; }

/** PostgreSQL adapter only. Its methods must run inside sharedWallet.transaction. */
export class PopXSqlStore {
  async request(tx, user, requestId) {
    const rows = await tx.unsafe('SELECT request_digest,terminal_response FROM sw_popx_native.requests WHERE user_id=$1 AND request_id=$2', [user, requestId]);
    return rows[0] ? { request_digest: rows[0].request_digest, response: parse(rows[0].terminal_response) } : null;
  }
  async saveRequest(tx, user, command, digest, response, now) {
    await tx.unsafe('INSERT INTO sw_popx_native.requests(user_id,request_id,request_digest,command,terminal_response,created_at) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6)',
      [user, command.request_id, digest, encode(command), encode(response), now]);
  }
  async active(tx, user, { lock = false } = {}) {
    const rows = await tx.unsafe(`SELECT internal_state FROM sw_popx_native.tickets WHERE user_id=$1 AND status IN ('queued','active') ORDER BY round_sequence,slot${lock ? ' FOR UPDATE' : ''}`, [user]);
    return rows.map(ticket);
  }
  async current(tx, user) {
    const rows = await tx.unsafe('SELECT DISTINCT ON (slot) internal_state FROM sw_popx_native.tickets WHERE user_id=$1 ORDER BY slot,round_sequence DESC,created_at DESC', [user]);
    return rows.map(ticket);
  }
  async byId(tx, user, id) {
    const rows = await tx.unsafe('SELECT internal_state FROM sw_popx_native.tickets WHERE user_id=$1 AND id=$2 FOR UPDATE', [user, id]);
    return ticket(rows[0]);
  }
  async roundSlot(tx, user, round, slot) {
    const rows = await tx.unsafe('SELECT internal_state FROM sw_popx_native.tickets WHERE user_id=$1 AND round_id=$2 AND slot=$3', [user, round, slot]);
    return ticket(rows[0]);
  }
  async insertTicket(tx, row) {
    await tx.unsafe(`INSERT INTO sw_popx_native.tickets(id,user_id,slot,round_id,round_sequence,model_version,model_sha256,accepted_request_id,reserve_wallet,stake_minor,liability_minor,auto_cashout_bps,status,version,authority_version,expires_at,public_state,internal_state,created_at,settled_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19,$20)`,
    [row.id,row.user_id,row.slot,row.round_id,row.round_sequence,row.model_version,row.model_sha256,row.accepted_request_id,row.reserve_wallet,row.stake_minor,row.liability_minor,row.auto_cashout_bps,row.status,row.version,row.authority_version,row.expires_at,encode(row.public),encode(row),row.created_at,row.settled_at]);
  }
  async updateTicket(tx, previous, row) {
    const rows = await tx.unsafe(`UPDATE sw_popx_native.tickets SET status=$4,version=$5,authority_version=$6,public_state=$7::jsonb,internal_state=$8::jsonb,settled_at=$9
      WHERE user_id=$1 AND id=$2 AND version=$3 RETURNING id`,
    [row.user_id,row.id,previous.version,row.status,row.version,row.authority_version,encode(row.public),encode(row),row.settled_at]);
    need(rows.length === 1, 'POPX_TICKET_WRITE_CONFLICT');
  }
  async ownerView(tx, user) {
    const rows = await tx.unsafe('SELECT account_scope,revision,fingerprint,snapshot FROM sw_popx_native.owner_views WHERE user_id=$1 FOR UPDATE', [user]);
    if (!rows[0]) return null;
    const revision = Number(rows[0].revision); need(isInteger(revision, 1), 'POPX_VIEW_REVISION_OVERFLOW');
    return { ...rows[0], revision, snapshot: parse(rows[0].snapshot) };
  }
  async saveView(tx, user, scope, revision, fingerprint, snapshot) {
    await tx.unsafe(`INSERT INTO sw_popx_native.owner_views(user_id,account_scope,revision,fingerprint,snapshot) VALUES($1,$2,$3,$4,$5::jsonb)
      ON CONFLICT(user_id) DO UPDATE SET account_scope=EXCLUDED.account_scope,revision=EXCLUDED.revision,fingerprint=EXCLUDED.fingerprint,snapshot=EXCLUDED.snapshot`,
    [user, scope, revision, fingerprint, encode(snapshot)]);
  }
  async activeUsers(sql, limit) {
    need(isInteger(limit, 1) && limit <= 100, 'POPX_RECONCILE_LIMIT');
    const rows = await sql.unsafe("SELECT user_id FROM sw_popx_native.tickets WHERE status IN ('queued','active') GROUP BY user_id ORDER BY min(created_at),user_id LIMIT $1", [limit]);
    return rows.map(row => row.user_id);
  }
}
