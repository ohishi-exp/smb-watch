# workers/timecard-pdf-watch

社内で動く timecard-pdf (yhonda-ohishi-pub-dev/timecard-pdf-rs) の版を 5 分ごとに読み、変わったら
LINE WORKS に知らせる Cloudflare Worker。timecard-pdf は watchtower が自動で入れ替えるので、
**実際に動いている版**を見て「更新された」を知らせる。社内側に鍵や常駐プログラムは置かない。

```text
cron (5 分ごと)
  └─ timecard-pdf-watch (scheduled だけ。fetch なし)
       └─ DO WatchState ("state" の 1 つだけ): 前回の版・連続失敗の回数
            ├─ TIMECARD_PDF_VPC (Workers VPC) ── Tunnel ── timecard-pdf の状態確認用ポート /version
            └─ AUTH_WORKER_NOTIFY (service binding → auth-worker の TimecardPdfWatchEntrypoint) notify(text)
```

## 知らせるとき

| いつ | 文面 |
|---|---|
| 初めて見えた | 👀 見張りを始めました |
| 版かコミットが変わった | ✅ 更新しました (前 → 後) |
| 3 回続けて応答が無い (約 15 分) | ❌ 応答していません (1 回だけ) |
| 停止を知らせたあと戻った | ✅ 復旧しました |

入れ替えの間の短い停止では知らせない。通知に失敗したときは状態を進めず、次の回で送り直す。
応答は形を検査し、版 (`x.y.z`) とコミット (40 桁の hex か `unknown`) 以外は文面に載せない。

## 検査

```sh
npm ci && npm run typecheck && npm test && npm run build   # build は deploy --dry-run。login 不要
```

`wrangler.toml` のまま `wrangler dev` を打たない (`vpc_services` が remote で Cloudflare API に繋ぐ)。

## 本番への切り替え

1. timecard-pdf-rs の `/version` と状態確認用ポートを含む版を本番に出し、そのポートを Tunnel から届くようにする
   (PDF の口は認証が無いので出さない)
2. auth-worker の `TimecardPdfWatchEntrypoint` を本番に出し、AUTH_CONFIG KV の `device-notify-targets` に
   `timecard-pdf-watch` の宛先を足す
3. VPC Service (HTTP、宛先は 1 のポート) を作り、`service_id` を `wrangler.toml` に入れる
4. タグ `worker-timecard-pdf-watch-v*` を打つ (`service_id` がプレースホルダのままだと CI が止める)
5. 「見張りを始めました」が届くことを確かめる
