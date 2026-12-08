import {DurableObject} from 'cloudflare:workers';
import worker from './worker.mjs';
import {TransferStore} from './transfer-store.mjs';
export default worker;
export class PlayerHandoff extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.store = new TransferStore(ctx.storage); }
  async begin(context) {
    const accepted = await this.store.begin(context);
    if (accepted) await this.ctx.storage.setAlarm(Date.now()+120000);
    return accepted;
  }
  context() { return this.store.context(); }
  attach(box) { return this.store.attach(box); }
  take() { return this.store.take(); }
  async alarm() { await this.ctx.storage.deleteAll(); }
}
