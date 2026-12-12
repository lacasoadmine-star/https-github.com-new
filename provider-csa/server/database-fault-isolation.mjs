// A checked-out pg client has no pool idle-error listener. A disconnect while
// its transaction is between queries must fail that operation, not the process.
// Attach listeners through the public pool events before handing out clients.
// SQL, query errors, release, rollback and all monetary retries stay untouched.
const installed = Symbol.for('superwin.csa.database-fault-isolation.v1');
const codes = new Set(['57P01','57P02','57P03','08000','08001','08003','08004','08006','08007','08P01',
  'ECONNRESET','ECONNREFUSED','EPIPE','ETIMEDOUT','ENOTFOUND']);

export function installDatabaseFaultIsolation(Pool, log = record => console.error(JSON.stringify(record))) {
  if (Object.hasOwn(Pool.prototype, installed)) return;
  const connect = Pool.prototype.connect;
  const pools = new WeakSet(), clients = new WeakSet();
  function report(phase, error) {
    try { log({event:'csa_database_connection_fault', phase,
      code:codes.has(error?.code) ? error.code : 'DATABASE_CONNECTION_ERROR'}); } catch {}
  }
  function protectClient(client) {
    if (clients.has(client)) return;
    clients.add(client);
    client.on('error', error => report('client', error));
  }
  Pool.prototype.connect = function (...args) {
    if (!pools.has(this)) {
      pools.add(this);
      this.on('connect', protectClient);
      this.on('acquire', protectClient);
      this.on('error', error => report('pool', error));
    }
    return connect.apply(this, args);
  };
  Object.defineProperty(Pool.prototype, installed, {value:true});
}
