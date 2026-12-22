/** 通知の判定と文面。Worker に依存しない純粋な関数だけを置く。 */

export interface Version {
  version: string;
  revision: string;
}

export interface State {
  /** 最後に知らせた版。null は一度も見えていない */
  seen: Version | null;
  /** 連続して応答が無かった回数 */
  failures: number;
  /** 停止を知らせ済みか */
  downNotified: boolean;
}

export const INITIAL_STATE: State = { seen: null, failures: 0, downNotified: false };

/**
 * 停止を知らせるまでの連続失敗回数。watchtower の入れ替えで 30 秒ほど止まるので、
 * 1 回の失敗では知らせない。
 */
export const DOWN_THRESHOLD = 3;

const VERSION_RE = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const REVISION_RE = /^(?:[0-9a-f]{40}|unknown)$/;

/** `/version` の応答を検査する。形が違えば null (通知の文面に外の文字列をそのまま載せない)。 */
export function parseVersion(body: unknown): Version | null {
  if (typeof body !== "object" || body === null) return null;
  const { name, version, revision } = body as Record<string, unknown>;
  if (name !== "timecard-pdf-rs") return null;
  if (typeof version !== "string" || !VERSION_RE.test(version)) return null;
  if (typeof revision !== "string" || !REVISION_RE.test(revision)) return null;
  return { version, revision };
}

function label(v: Version): string {
  return v.revision === "unknown" ? `v${v.version}` : `v${v.version} (${v.revision.slice(0, 7)})`;
}

export interface Decision {
  next: State;
  /** 送る文面。null なら何も送らない */
  message: string | null;
}

/** 前回の状態と今回の観測 (応答が無い・読めないときは null) から、次の状態と通知を決める。 */
export function decide(state: State, observed: Version | null): Decision {
  if (observed === null) {
    const failures = state.failures + 1;
    // 一度も見えていないうちは知らせない (接続先の準備中に鳴らさない)
    if (state.seen === null || state.downNotified || failures < DOWN_THRESHOLD) {
      return { next: { ...state, failures }, message: null };
    }
    return {
      next: { ...state, failures, downNotified: true },
      message: `❌ タイムカード PDF が応答していません\n最後に見えた版: ${label(state.seen)}`,
    };
  }

  const next: State = { seen: observed, failures: 0, downNotified: false };
  if (state.seen === null) {
    return { next, message: `👀 タイムカード PDF の見張りを始めました\n今の版: ${label(observed)}` };
  }
  const changed =
    state.seen.version !== observed.version || state.seen.revision !== observed.revision;
  if (changed) {
    return {
      next,
      message: `✅ タイムカード PDF を更新しました\n${label(state.seen)} → ${label(observed)}`,
    };
  }
  if (state.downNotified) {
    return { next, message: `✅ タイムカード PDF が復旧しました\n今の版: ${label(observed)}` };
  }
  return { next, message: null };
}
