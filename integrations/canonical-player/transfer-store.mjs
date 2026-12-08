// One object per browser transfer. Only encrypted cookies are persisted.
export class TransferStore {
  constructor(storage, now = Date.now) { this.storage = storage; this.now = now; }
  async begin(context) {
    return this.storage.transaction(async tx => {
      if (await tx.get('transfer')) return false;
      await tx.put('transfer', {...context, phase:'waiting', expires:this.now()+120000});
      return true;
    });
  }
  async context() {
    const record = await this.storage.get('transfer');
    if (!record || record.expires <= this.now()) return null;
    const {source, path, kind, phase, expires} = record;
    return {source, path, kind, phase, expires};
  }
  async attach(box) {
    return this.storage.transaction(async tx => {
      const record = await tx.get('transfer');
      if (!record || record.phase !== 'waiting' || record.expires <= this.now()) return false;
      await tx.put('transfer', {...record, box, phase:'ready', expires:Math.min(record.expires,this.now()+60000)});
      return true;
    });
  }
  async take() {
    return this.storage.transaction(async tx => {
      const record = await tx.get('transfer');
      if (!record || record.phase !== 'ready' || record.expires <= this.now()) return null;
      await tx.delete('transfer');
      return record;
    });
  }
}
