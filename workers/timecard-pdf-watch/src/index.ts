import { DurableObject } from "cloudflare:workers";
import type { State } from "./logic";
import { runOnce, type Notifier } from "./watch";

export interface Env {
  TIMECARD_PDF_VPC: Fetcher;
  WATCH_STATE: DurableObjectNamespace<WatchState>;
  AUTH_WORKER_NOTIFY: Notifier;
}

const KEY = "state";

/** 前回の状態を持つ。走行もこの中で行い、cron が重なっても 1 つずつ処理する。 */
export class WatchState extends DurableObject<Env> {
  private running: Promise<void> = Promise.resolve();

  async run(): Promise<void> {
    const current = this.running.then(() =>
      runOnce(this.env.TIMECARD_PDF_VPC, this.env.AUTH_WORKER_NOTIFY, {
        get: () => this.ctx.storage.get<State>(KEY),
        put: (state) => this.ctx.storage.put(KEY, state),
      }),
    );
    this.running = current.catch(() => undefined);
    return current;
  }
}

export default {
  async scheduled(_controller, env): Promise<void> {
    await env.WATCH_STATE.get(env.WATCH_STATE.idFromName("state")).run();
  },
} satisfies ExportedHandler<Env>;
