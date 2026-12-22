import { describe, expect, it } from "vitest";
import { decide, DOWN_THRESHOLD, INITIAL_STATE, parseVersion, type State } from "../src/logic";

const A = { version: "0.5.14", revision: "a".repeat(40) };
const B = { version: "0.5.15", revision: "b".repeat(40) };
const up = (seen = A): State => ({ seen, failures: 0, downNotified: false });

describe("parseVersion", () => {
  it("正しい形だけ通す", () => {
    expect(parseVersion({ name: "timecard-pdf-rs", ...A })).toEqual(A);
    expect(parseVersion({ name: "timecard-pdf-rs", version: "1.2.3", revision: "unknown" })).toEqual({
      version: "1.2.3",
      revision: "unknown",
    });
  });
  it.each([
    null,
    "OK",
    {},
    { name: "other", ...A },
    { name: "timecard-pdf-rs", version: "1.2.3\nhttp://x", revision: A.revision },
    { name: "timecard-pdf-rs", version: "1.2", revision: A.revision },
    { name: "timecard-pdf-rs", version: "1.2.3", revision: "<b>" },
    { name: "timecard-pdf-rs", version: "1.2.3" },
  ])("違う形は null: %j", (body) => expect(parseVersion(body)).toBeNull());
});

describe("decide", () => {
  it("初回は見張りの開始を知らせる", () => {
    const d = decide(INITIAL_STATE, A);
    expect(d.next).toEqual(up());
    expect(d.message).toContain("v0.5.14 (aaaaaaa)");
  });
  it("同じ版なら黙る", () => expect(decide(up(), A)).toEqual({ next: up(), message: null }));
  it("版が変わったら知らせる", () => {
    const d = decide(up(), B);
    expect(d.next).toEqual(up(B));
    expect(d.message).toBe("✅ タイムカード PDF を更新しました\nv0.5.14 (aaaaaaa) → v0.5.15 (bbbbbbb)");
  });
  it("版が同じでもコミットが違えば知らせる (作り直し)", () =>
    expect(decide(up(), { ...A, revision: B.revision }).message).toContain("更新しました"));
  it("続けて失敗したときだけ、1 回だけ停止を知らせ、戻ったら復旧を知らせる", () => {
    let s = up();
    const messages: (string | null)[] = [];
    for (let i = 0; i < DOWN_THRESHOLD + 3; i++) {
      const d = decide(s, null);
      messages.push(d.message);
      s = d.next;
    }
    expect(messages.filter((m) => m !== null)).toHaveLength(1);
    expect(messages[DOWN_THRESHOLD - 1]).toContain("応答していません");
    const back = decide(s, A);
    expect(back.message).toContain("復旧しました");
    expect(back.next).toEqual(up());
  });
  it("短い停止のあと同じ版なら黙る", () => {
    const d = decide(decide(up(), null).next, A);
    expect(d).toEqual({ next: up(), message: null });
  });
  it("停止を知らせたあと別の版で戻ったら、更新として知らせる", () =>
    expect(decide({ seen: A, failures: 9, downNotified: true }, B).message).toContain("更新しました"));
  it("一度も見えていないうちは、失敗しても黙る", () => {
    let s = INITIAL_STATE;
    for (let i = 0; i < 10; i++) {
      const d = decide(s, null);
      expect(d.message).toBeNull();
      s = d.next;
    }
  });
});
