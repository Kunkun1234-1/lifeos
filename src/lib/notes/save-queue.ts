export type NotePatch = Record<string, unknown>;

/** Serializes writes, retaining each failed patch under its original note ID. */
export class NoteSaveQueue {
  private pending = new Map<string, NotePatch>();
  private inFlight: { id: string; patch: NotePatch } | null = null;
  private running: Promise<boolean> | null = null;
  error: string | null = null;
  version = 0;

  constructor(
    private write: (id: string, patch: NotePatch) => Promise<unknown>,
    private changed: () => void = () => {},
  ) {}

  private notify() { this.version++; this.changed(); }
  get dirty() { return this.pending.size > 0 || this.inFlight !== null; }
  get saving() { return this.inFlight !== null; }
  patchFor(id: string): NotePatch {
    return { ...(this.inFlight?.id === id ? this.inFlight.patch : {}), ...this.pending.get(id) };
  }
  entries() {
    const ids = new Set([...this.pending.keys(), ...(this.inFlight ? [this.inFlight.id] : [])]);
    return [...ids].map((id) => [id, this.patchFor(id)] as const);
  }
  enqueue(id: string, patch: NotePatch) {
    this.pending.set(id, { ...this.pending.get(id), ...patch });
    this.notify();
  }
  flush(): Promise<boolean> {
    if (this.running) return this.running;
    // Defer starting until `running` is assigned, including synchronously rejected writes.
    this.running = Promise.resolve().then(async () => {
      this.error = null;
      while (this.pending.size) {
        const [id, patch] = this.pending.entries().next().value!;
        this.pending.delete(id);
        this.inFlight = { id, patch };
        this.notify();
        try {
          await this.write(id, patch);
        } catch (error) {
          this.pending.set(id, { ...patch, ...this.pending.get(id) });
          this.error = error instanceof Error ? error.message : "保存失败，请重试";
          return false;
        } finally {
          this.inFlight = null;
          this.notify();
        }
      }
      return true;
    }).finally(() => { this.running = null; this.notify(); });
    return this.running;
  }
}
