import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "smol-toml";

const config = parse(readFileSync("wrangler.toml", "utf8"));
const source = readFileSync("src/index.ts", "utf8");

describe("公開範囲", () => {
  it("外から届く口を持たない", () => {
    expect(config.workers_dev).toBe(false);
    expect(config.preview_urls).toBe(false);
    for (const key of ["route", "routes", "env", "account_id"]) expect(config).not.toHaveProperty(key);
    expect(source).not.toMatch(/\bfetch\s*\(/);
  });
  it("通知の口は専用の entrypoint だけ", () =>
    expect(config.services).toEqual([
      { binding: "AUTH_WORKER_NOTIFY", service: "auth-worker", entrypoint: "TimecardPdfWatchEntrypoint" },
    ]));
});
