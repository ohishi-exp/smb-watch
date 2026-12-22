import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "../src/logic";
import { readVersion, runOnce, type Store } from "../src/watch";

const A = { version: "0.5.14", revision: "a".repeat(40) };
const B = { version: "0.5.15", revision: "b".repeat(40) };
const target = (respond: () => Response | Promise<Response>) => ({ fetch: vi.fn(async () => respond()) });
const serving = (v: typeof A) => target(() => Response.json({ name: "timecard-pdf-rs", ...v }));

function memory(initial?: State): Store & { value: State | undefined } {
  const m = {
    value: initial,
    get: async () => m.value,
    put: async (s: State) => {
      m.value = s;
    },
  };
  return m;
}

beforeEach(() => {
  for (const k of ["log", "warn", "error"] as const) vi.spyOn(console, k).mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("readVersion", () => {
  it("/version を読む", async () => {
    const t = serving(A);
    expect(await readVersion(t)).toEqual(A);
    expect(t.fetch).toHaveBeenCalledWith("http://timecard-pdf.internal/version", expect.anything());
  });
  it("届かない・502・JSON でない・形が違うのは null", async () => {
    expect(await readVersion(target(() => Promise.reject(new Error("x"))))).toBeNull();
    expect(await readVersion(target(() => new Response("", { status: 502 })))).toBeNull();
    expect(await readVersion(target(() => new Response("OK")))).toBeNull();
    expect(await readVersion(target(() => Response.json({})))).toBeNull();
  });
});

describe("runOnce", () => {
  const seenA: State = { seen: A, failures: 0, downNotified: false };

  it("更新を知らせて状態を進める", async () => {
    const notify = vi.fn(async () => ({ status: 200 }));
    const store = memory(seenA);
    await runOnce(serving(B), { notify }, store);
    expect(notify).toHaveBeenCalledOnce();
    expect(store.value?.seen).toEqual(B);
    await runOnce(serving(B), { notify }, store);
    expect(notify).toHaveBeenCalledOnce();
  });
  it("通知が失敗・例外なら状態を進めず、次の回で送り直す", async () => {
    const store = memory(seenA);
    await runOnce(serving(B), { notify: async () => ({ status: 503 }) }, store);
    expect(store.value).toEqual(seenA);
    await runOnce(serving(B), { notify: () => Promise.reject(new Error("x")) }, store);
    expect(store.value).toEqual(seenA);
    const notify = vi.fn(async () => ({ status: 200 }));
    await runOnce(serving(B), { notify }, store);
    expect(notify).toHaveBeenCalledOnce();
    expect(store.value?.seen).toEqual(B);
  });
  it("変わりが無ければ書き込まない", async () => {
    const store = memory(seenA);
    const put = vi.spyOn(store, "put");
    await runOnce(serving(A), { notify: async () => ({ status: 200 }) }, store);
    expect(put).not.toHaveBeenCalled();
  });
});
