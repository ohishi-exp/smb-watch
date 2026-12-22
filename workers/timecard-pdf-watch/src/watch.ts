import { decide, INITIAL_STATE, parseVersion, type State, type Version } from "./logic";

/** auth-worker の `TimecardPdfWatchEntrypoint` のうち使う分。失敗は throw せず status で返る。 */
export interface Notifier {
  notify(text: string): Promise<{ status: number }>;
}

export interface Store {
  get(): Promise<State | undefined>;
  put(state: State): Promise<void>;
}

const TIMEOUT_MS = 10_000;

/** 版を読む。届かない・200 でない・形が違うのは、どれも null (= 見えていない)。 */
export async function readVersion(target: Pick<Fetcher, "fetch">): Promise<Version | null> {
  try {
    // 宛先は VPC Service の設定で決まる。URL の host は使われないので名目の名前を書く
    const res = await target.fetch("http://timecard-pdf.internal/version", {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status !== 200) {
      console.warn(JSON.stringify({ event: "version_unavailable", status: res.status }));
      return null;
    }
    const version = parseVersion(await res.json());
    if (version === null) console.warn(JSON.stringify({ event: "version_malformed" }));
    return version;
  } catch (e: unknown) {
    const kind = e instanceof Error ? e.name : "unknown";
    console.warn(JSON.stringify({ event: "version_unreachable", kind }));
    return null;
  }
}

/** 1 回分の見張り。通知に失敗したら状態を進めず、次の回で送り直す。 */
export async function runOnce(
  target: Pick<Fetcher, "fetch">,
  notifier: Notifier,
  store: Store,
): Promise<void> {
  const state = (await store.get()) ?? INITIAL_STATE;
  const { next, message } = decide(state, await readVersion(target));

  if (message !== null) {
    let status = 0;
    try {
      ({ status } = await notifier.notify(message));
    } catch (e: unknown) {
      console.error(JSON.stringify({ event: "notify_threw", kind: e instanceof Error ? e.name : "unknown" }));
    }
    if (status < 200 || status >= 300) {
      console.error(JSON.stringify({ event: "notify_failed", status }));
      return;
    }
    console.log(JSON.stringify({ event: "notified" }));
  }
  if (JSON.stringify(next) !== JSON.stringify(state)) await store.put(next);
}
