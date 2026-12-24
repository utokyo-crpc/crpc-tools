# AI活用の月次報告

作成日：2026-11-13
改訂日：2026-12-25

各メンバーの端末で、前月の Claude Code の使い方を Claude が自動でまとめ、Box の `Projects/センター共通/AI活用/月次報告/<YYYY-MM>/<氏名>.md` に置く。報告は CRPC の業務メンバー全員が読める。人事評価には使わない。

- 入れ方：crpc-tools を最新にして install.bat（Mac は install.command）を実行する。途中で「月次報告に使う氏名」を聞かれたら、漢字で空白なしに入れる（2回目以降は聞かれない）。これで毎日 10:00 の定期実行が登録される（Windows はタスク スケジューラの「CRPC AI活用 月次報告」、Mac は launchd の `jp.crpc.monthly-report`）
- 手で動かすときは Claude Code で `/monthly-claude-report`
- 本体は他の組織と共有する claude-toolkit の `tools/monthly-report/`（`vendor/claude-toolkit`）で、動き・載せる範囲・複数の端末の扱いはそこの README.md が正本。CRPC に固有の値（置き先の Box のフォルダ・アカウント・読む人）はこのフォルダの `profile.json` が持つ
- 端末の環境の点検（`envcheck.mjs`）は、`profile.json` の `afterRun` で、本体が月次報告の後に呼ぶ（本体の README.md「4.2. 組織側のスクリプト」）
- `run.mjs` は 2026-12-05 より前に登録した定期実行の入口として残してある。install を実行し直すと本体を直接呼ぶ形に変わる
- Mac は、crpc-tools を `~/Desktop`・`~/Documents` に置いていても定期実行が動くよう、本体が動かすファイルを `~/.config/crpc/monthly-report-app/` に写して動かす（本体の README.md「3.」）。登録と写しは、crpc-tools を更新した後に Claude Code で発言したときにフックが直す（インストーラの再実行は要らない。本体の README.md「3.」）

## 端末の環境の点検

点検結果はこの端末の`~/.config/crpc/monthly-report/env/<氏名>_<端末名>.json`に保存します。メンバー一覧への自動送信は停止中です。合言葉の取得や入力は不要です。月次報告本体のBoxへの提出は従来どおりです。

初回の点検後に報告の提出が成功した場合は、次の点検時に直近提出月を更新します。点検項目と判定方法は`envcheck.mjs`に記載しています。会話本文や認証情報は結果に含めません。

### 登録済みの端末での確認

1. crpc-toolsのフォルダで`git pull`と`git submodule update --init --recursive`を実行します。
2. MacではClaude Codeで一度発言し、定期実行の登録を更新します。
3. Claude Codeで`/monthly-claude-report`を実行します。Boxへの提出状況と、端末環境を保存したか点検済みである旨の表示をそれぞれ確認します。定期実行の確認は次の実行時に行います。

### 開発用の試験

`node monthly-report/test/envcheck.test.mjs`で端末内の保存を、`node monthly-report/test/gas-receiver.test.mjs`で模擬の一覧への反映を確認します。両方とも外部に送信しません。

`gas/MemberList_envReceiver`は集計処理の試験用です。Webアプリの入口はありません。運用には、認証した利用者のメールアドレスをサーバー側で取得し、一覧の`email_g`と照合する仕組みが必要です。

設計の考え方は、齋藤側の設計文書（utokyo の `CRPC/claude-adoption/usage-monthly-report-design.md`）にある。
