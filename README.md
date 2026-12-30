# アクワイア（Acquire）— TV + スマホ LANマルチプレイ

リビングのテレビ（MacのHDMI / AirPlayミラーリング `/tv`）と、参加者のスマートフォン（`/play`）を同じWi-Fiでつないで遊ぶ日本語版「アクワイア」です。外部クラウド・データベース・ターミナル操作は不要です。

## かんたん起動（ダブルクリックのみ）
1. 配布 `.zip` を解凍します（Node.js 20以上がMacまたはWindowsに入っていればOK）。
2. **`start.command`**（Mac）または **`start.bat`**（Windows）をダブルクリックすると、自動でサーバーが起動しブラウザで `/tv` 画面が開きます。
3. TVに表示されたQRコードをスマホで読み取ると、各スマホが専用コントローラー（`/play`）になります。空き枠にAI Bot（堅実AI / 積極AI / 相乗りAI）を入れれば1人でも遊べます。

## 主な特徴
- **ルール準拠 & 逆転要素**: 12×9盤面・7ホテルチェーン（手頃2 / 中堅3 / 高級2）・25株保守・安全圏（11区画以上）・合併ボーナス・2:1交換/売却、さらに手番順資金補正・秘密の投資方針・経営支援配当・同点判定（4段階）を実装。
- **オンボーディング & フィナーレ**: 4枚の簡潔ルールスライド＋7場面の解説付きAI実践デモ、終了時の5段階内訳開示と総資産推移グラフ。
- **DESIGN.md v0.7 準拠**: 全8カラーパック（Soft Spectrum標準＋Bisque / Graphite / Canopy / Orbital / Copper & Patina / Magma / Riso Punch）、独立Light/Dark切替、Mac/TV表示切替、Quicksand 700 / M PLUS Rounded 1c 500 / DM Mono 500バンドル、ゼロ平均微細粒子とボタン限定ライティング。
- **ローカルLANセキュリティ**: 厳格な Host/Origin 許可リスト（CORS `*` 不使用）、`zod` 境界検証、`64KB` 上限、`actionId` 冪等重複排除、サーバー側Secret分離、アトミックJSON自動保存、別スマホからの4桁PIN引き継ぎ（トークン＆PIN即時ローテーション）。

## 開発用コマンド
```bash
npm install
npm run typecheck
npm test
npm run build
npm start
```

## Multi-Agent Workflow
- **Always-on rules & P0/P1 review rubric**: [`AGENTS.md`](./AGENTS.md) (`CLAUDE.md` symlink).
- **Branching & merge policy**: PRs from `agent/<tool>/<slug>` into `main`; human owner merges.
