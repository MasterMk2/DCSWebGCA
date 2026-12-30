<div align="center">

<img src="public/icon.svg" width="120" alt="DCS Web GCA logo" />

# DCS Web GCA

**Web-based ATC console (GCA / GCI / TWR) for DCS World dedicated servers**

</div>

DCS World Dedicated Server 向けのブラウザベース管制コンソールです。
導入済みの **Tacview** のリアルタイム ACMI テレメトリを TCP で購読し、進入誘導を計算して
WebSocket でブラウザの管制画面に配信します。DCS 側に追加の Lua や MOD は要りません。

## アーキテクチャ

```
[DCS Server 1..N] --(Tacview real-time telemetry, TCP)--> +---------------------+
                                                          |  dcs-web-gca (Node) |
[DCSServerBot RestAPI] --(滑走路ジオメトリ, HTTP)-------->  |  ACMI parse         |
                                                          |  トラック状態管理    |
                                                          |  進入誘導計算        |
                                                          +----------+----------+
                                                                     |
                                        HTTP (静的 + REST) / WS (5Hz スナップショット)
                                                                     v
                                                      [ブラウザ] GCA / GCI / TWR
```

- 1 プロセスで **複数の DCS サーバ** を同時購読する (`sources[]`)。ブラウザ側で切り替える。
- PC / タブレットでは画面いっぱいに収まり、ページはスクロールしない (左にスコープ、右に詳細パネル)。
  高さ 600px 以下 (スマホの横向き、200% 拡大など) ではページを縦にスクロールする。
  スマホ幅では縦に並び、モードの切り替えは画面下のタブで行う。
- ブラウザごとに (サーバ, 滑走路) を選ぶ。他の管制官の画面には影響しない。
- 滑走路は **DCS 実データ**から取得する (下記)。マップが変わっても設定を書き換えなくてよい。

## 管制モード

| モード | 概要 |
|---|---|
| **GCA (PAR)** | 精密進入レーダー。方位スコープ + 仰角スコープ (実機の PAR と同じく**距離は対数目盛り**で、接地点に近いほど拡大。機体の記号は、方位スコープでは滑走路に対する機首の向き、仰角スコープでは昇降の向きを指す) と、右に「誘導中の機体」カード (誘導指示・RNG / AZ DEV / GS DEV・偏差の推移・最新の誘導文)、最終進入の一覧、誘導文ログ。誘導中の機体は**最も近い機体を自動で追い**、一覧かスコープの機体を選ぶと固定される (「自動に戻す」で解除)。**トークダウン文** ("Viper-1, 5.2 miles from touchdown, on course, on glidepath, altitude should be 1900 feet.") を自動生成してログに流す |
| **GCI** | 迎撃管制。PPI スコープ (5〜120 nm、速度ベクトル付き)。**ドラッグでスコープをパン** (「中心に戻す」で滑走路末端に戻る)、**カーソル位置の Bullseye 方位/距離**を常時表示。航空機一覧の **OWN / TGT** で自機と目標を指定 (スコープの機体クリックでも TGT) すると STEER / RNG / ΔALT / CLOSURE / TTI / 目標の Bullseye を表示 |
| **TWR** | 飛行場管制。滑走路と進入センターラインを描いたスコープ (既定 6 nm、1〜15 nm) + 近い順の場周トラフィック一覧 (対地高度付き)。一覧かスコープで機体を選ぶと強調表示 |
| **LSO** | 空母着艦支援。空母 (Sea) トラックを基準に、グライドスロープ偏差 (3° 対 HIGH/LOW)、ラインアップ (R/L)、距離・対デッキ高度・AoA (対応ストリームのみ) をラインアップ / 降下角スコープ + LSO 台からの見え方と「誘導中の機体」カードに表示 (1〜8 nm)。空母は種別に `AircraftCarrier` を含む艦を候補にし、1 隻なら自動で選ぶ。誘導中の機体は空母後方から進入中の最も近い機体を自動で追い、一覧かスコープで選ぶと固定される |

## 画面の操作

- **FFS ホーム**: 左上のリンクで 1 つ上の階層 (`../`) に戻る。`/gca/` に置いた場合はサイトのトップになる。
- **表示距離**: 各スコープ見出しの **− / +** で段階的に、ホイール / ピンチで連続的に変える。
- **キーボード**: `1`〜`4` でモード切替 (GCA / GCI / TWR / LSO)、`M` で地図の表示切替、`C` で GCI スコープを中心に戻す、
  `Esc` で選択を解除。モードのタブは矢印キーでも移動できる。入力欄やセレクタにフォーカスがある間は無効。
- **記憶する設定** (`localStorage`): 最後に開いたモード、サーバー、サーバーごとの滑走路、各スコープの表示距離、
  地図・性能表示の ON/OFF。URL の `#gca` / `#gci` / `#twr` / `#lso` でモードを直接開ける。
- **接続状態**: WebSocket や Tacview ストリームが切れた、滑走路データを取得中、などの状態は情報バー左端の
  警告表示に出る。データが古い間はスコープを暗く表示する。

## マップ背景とレイテンシー表示

- ヘッダーの **地図** ボタンで GCI/TWR のレーダー画面に OpenStreetMap タイルの地図背景を重ねられる
  (ON/OFF は `localStorage` に記憶)。地図は暗い配色に反転して描画し (canvas の filter に対応しない
  ブラウザでは薄く重ねるだけ)、取得失敗時 (オフライン等) は自動的にレーダーのみの表示にフォールバックする。
- ヘッダーの **性能** ボタンで更新頻度 (Hz) と受信レイテンシー (サーバー送信時刻 `sentAt` →
  ブラウザ受信) を表示する。時計差が大きい場合はスナップショット経過時間へフォールバックする。

## Bullseye (GCI)

ACMI ストリーム中の `Type=Navaid+Static+Bullseye` オブジェクトを連合ごとに保持し、GCI 画面で
カーソル位置の **BULLS(色) 方位/距離** (真方位・nm) を表示します。マーカーもスコープ上に描画します。

- Bullseye は**ミッション開始時に一度だけ**送られる静的オブジェクトなので、トラックの stale 削除
  (`staleAfterSec`) の対象外として別に保持する。ストリーム再接続時のみクリアされる。
- 連合ごとに複数ある場合は GCI 画面の **BULLS** セレクタで切り替える (1 つだけなら非表示)。
- 座標は DCS ネイティブ (u/v) が両側にあればそのまま平面計算し、無ければ lat/lon で中点緯度の
  スケールを使う (Bullseye は 50 nm 以上離れることがあり、末端の cos(lat) では誤差が出るため)。
- 実サーバで Bullseye が流れているかは `TACVIEW_DEBUG=1` + `GET /api/diagnostics` の
  `types.counts` に `Bullseye` を含む Type があるかで確認できる。

## 滑走路データ

GCA の精度は滑走路末端の座標精度そのものなので、手打ちせず **DCS 自身から取得**します。
DCSServerBot の RestAPI 経由で `Airbase.getRunways()` の結果 (滑走路中心の DCS 座標・course・
length・width) を引き、両端の末端座標を計算します。

```
GET {baseUrl}{prefix}/servers                                -> theatre / status / 地上風
GET {baseUrl}{prefix}/airbases?server_name=...               -> 飛行場一覧 (bot のキャッシュ)
GET {baseUrl}{prefix}/airbase?server_name=&airbase_name=...  -> 滑走路 (ミッションスレッドで Lua 実行)
```

- 最後の 1 本はシムスレッドを触るので **1.5 秒間隔**で舐め、結果は **theatre 単位で
  `cache/runways_<theatre>.json` に保存**する。同じマップなら 2 回目以降は sweep しない
  (別サーバが同じマップを開いた場合もキャッシュを共有する)。
- ミッション変更 (ACMI の `Title` 変化) を検知して 15 秒後に再取得。サーバが停止中の場合は
  sweep せず、キャッシュがあればそれを使う。
- DCSSB が無い環境では `sources[].runways[]` に手書きした滑走路がそのまま使われる
  (両方ある場合は手書きが優先)。
- 初期表示の滑走路は `defaultAirbase` の両端のうち**向かい風側**を自動選択する。

## ACMI / Tacview プロトコル実装メモ

DCS + Tacview 1.9.5 の実ストリームに合わせてある。ハマりどころ:

- ハンドシェイクは `XtraLib.Stream.0\nTacview.RealTimeTelemetry.0\n<client>\n<password>\0`。
  これを送らないとホストは 1 バイトも返さない。
- 行は `<id>,<key>=<value>,...`。**プロパティはカンマ区切り、`T=` の中身はパイプ区切り**。
- `T=` のフィールド数で意味が変わる:
  `3 = lon|lat|alt` / `5 = lon|lat|alt|u|v` / `9 = lon|lat|alt|roll|pitch|yaw|u|v|heading`。
  9 フィールド前提で決め打ちすると 5 フィールド時に u/v が roll/pitch に化ける。
- lon/lat はヘッダの `ReferenceLongitude` / `ReferenceLatitude` からの**相対値**。
- `u`/`v` は記録のネイティブ直交座標 = **DCS のミッション座標 (メートル)**。`u = DCS z (東)`、
  `v = DCS x (北)`。DCSSB から取る滑走路座標と同じ系なので、投影誤差ゼロで進入計算ができる。
- 値の中のカンマ・改行はバックスラッシュエスケープ。ブリーフィングは複数行にまたがる。
- 機体タイプは `Air+FixedWing` / `Air+Rotorcraft` のようなタグ列。`Airplane` ではない。
- **DCS は IAS/TAS を出さない**。速度は連続する位置サンプルから対地速度として算出している。

## 設定

`config/config.json` (無ければ `config/config.example.json` にフォールバック)。

| キー | 意味 |
|---|---|
| `server.port` / `server.bind` | HTTP/WS の待受 |
| `server.broadcastIntervalMs` | スナップショット配信間隔 (既定 200ms = 5Hz) |
| `dcssb.enabled` / `baseUrl` / `prefix` / `apiKey` | DCSServerBot RestAPI |
| `dcssb.requestSpacingMs` | airbase sweep の間隔 (シム負荷対策、既定 1500ms) |
| `gca.azToleranceDeg` / `gsToleranceDeg` | ON COURSE / ON GLIDEPATH と判定する幅 |
| `gca.talkdownIntervalSec` / `talkdownMaxRangeNm` | トークダウンの再送間隔と対象距離 |
| `sources[].tacview` | 各 DCS サーバの Tacview リアルタイムポート |
| `sources[].dcssbServerName` | DCSServerBot 上のサーバ名 (servers.yaml と一致させる) |
| `sources[].defaultAirbase` | 初期表示の飛行場 (向かい風側の末端が選ばれる) |
| `sources[].runways[]` | 手書き滑走路 (任意) |

環境変数で上書きできるもの: `GCA_CONFIG` `GCA_PORT` `GCA_BIND` `GCA_CACHE_DIR`
`DCSSB_BASE_URL` `DCSSB_API_PREFIX` `DCSSB_API_KEY` `TACVIEW_HOST` `TACVIEW_PORT`
`TACVIEW_PASSWORD` (後者 3 つは 1 番目の source に適用、開発用)。

**API キーは設定ファイルに書かず `DCSSB_API_KEY` で渡すこと。**

### 機体単位の更新停止からの回復 (#12)

ストリーム全体が生きていても、既知のプレイヤー機体の位置更新だけが止まる場合を監視する。
ACMI は差分形式なので、駐機中の無更新を障害と決めつけない。既定では位置が 30 秒以上更新されず、
シミュレーション時刻が進んでいるとき、同じ Tacview サーバへ短時間の確認用接続を 1 本だけ開く。
その初期スナップショットと元の位置を比較し、**同じミッション・同じ機体の位置差が 1 m を超え、
確認中も本接続の当該機体が更新されていない場合だけ**、本接続を再接続する。
確認用の位置を本接続のデータへ直接混ぜることはしない。通常の再接続同様、再ダンプまで表示が一時途切れる。

`sources[].tacview.aircraftRecovery` で source ごとに調整できる:

| キー | 既定値 | 許容範囲・動作 |
|---|---|---|
| `enabled` | `true` | `false` で追加の確認用接続を完全に停止 |
| `staleAfterMs` | `30000` | 15000–3600000 ms、位置更新がない時間 |
| `probeIntervalMs` | `120000` | 30000–3600000 ms、確認接続の開始間隔。失敗・本接続再接続後も維持 |
| `probeTimeoutMs` | `10000` | 1000–30000 ms、接続・認証・スナップショット待ちを含む確認接続の総時間 |

健康監視は 10 秒間隔。確認用接続は再帰的に確認を行わず、時間切れ・切断・停止時に破棄する。
削除通知、ID 再利用、ミッション切り替え、確認中の位置更新は古い確認結果を無効化する。
停止中・消失済みの機体、失敗した確認接続、時刻の進まないストリームだけを根拠に本接続を切断しない。
`/api/health` の各 source の `aircraftRecovery` に確認回数・回復回数・最終時刻・実行中状態を表示する。

追加負荷は source あたり既定で最大 2 分に 1 回・10 秒の TCP 接続。静止機体も確認対象にはなるが、
位置が同じなら本接続は維持する。1 回の対象は最大 128 機、順番に確認し、監視記録は最大 2048 件・
最終更新から 1 時間保持する。元の接続で一度も観測していない機体、`Pilot` や位置のない機体、
`ReferenceTime` のないストリームは対象外。Tacview 側で追加接続を制限している環境では回復できないため、
必要に応じて無効化する。実サーバでの負荷・回復時間の確認は導入時に別途行う。

## API

| エンドポイント | 内容 |
|---|---|
| `GET /api/config` | source 一覧と誘導パラメータ |
| `GET /api/runways?source=` | 滑走路定義と取得状態 |
| `GET /api/state?source=&runway=` | 現在のスナップショット (REST フォールバック) |
| `GET /api/health` | source ごとの接続状態 (200 / 503) |
| `WS /ws` | `hello` / `sources` / `runways` / `tracks` / `transcript`。クライアントから `subscribe` `selectRunway` `refreshRunways` |

静的ファイルの参照はすべて相対パスなので、`/gca/` のようなサブパス配下に
リバースプロキシしても動く。

## ローカル開発

Node22の固定実行環境・分離したcheck・コンテナ検証と公開影響は
[実行環境の移行候補](docs/node22-runtime-candidate.md) を参照してください。

```bash
npm ci

# ターミナル1: モック Tacview サーバ (本物と同じハンドシェイク + ACMI 2.2 を喋る)
npm run mock

# ターミナル2:
TACVIEW_PORT=34251 npm start     # http://localhost:8080
```

テスト:

```bash
npm test              # ユニットテスト + 合成 TCP による更新停止・回復検証
npm run smoke         # mock + サーバを起動して REST と WS を検証
npm run check         # 固定の合成設定で上記を通す（本番設定を継承しない）
```

## デプロイ (Docker)

GitHub Actions (`.github/workflows/docker.yml`) が `main` への push と `v*` タグで
`ghcr.io/mastermk2/dcswebgca` を自動ビルドする。リポジトリが private の間は
package も private なので、pull 側で `docker login ghcr.io` (read:packages 権限の PAT) が要る。

```bash
# 1) 公開イメージを使う
docker compose up -d          # docker-compose.yml は ghcr.io の latest を参照

# 2) 手元のコードで動かす (fork/改造中はこちら)
docker compose up -d --build  # docker-compose.yml の build: . を有効化
# あるいは
docker build -t dcs-web-gca .
docker run -d --name dcs-web-gca \
  -p 8080:8080 \
  -e DCSSB_API_KEY=xxxxx \
  -v $PWD/config/config.json:/app/config/config.json:ro \
  -v dcs_web_gca_cache:/app/cache \
  dcs-web-gca
```

- `/app/cache` は滑走路キャッシュ。volume を当てないと再作成のたびに airbase sweep
  (= シムスレッドでの Lua 実行) をやり直すので、必ず永続化する。
- DCS / DCSServerBot と同じ Docker ネットワークに載せると、`dcs-server-1:18131` のような
  コンテナ名で Tacview ポートに到達できる。複数サーバ構成の実例は
  `ffs-dcs-server/docker-compose.yml` の `dcs-web-gca` サービスを参照。

## デプロイ (systemd)

```bash
sudo mkdir -p /opt/dcs-web-gca && sudo chown $USER /opt/dcs-web-gca
git clone https://github.com/MasterMk2/DCSWebGCA.git /opt/dcs-web-gca
cd /opt/dcs-web-gca && npm install --omit=dev
cp config/config.example.json config/config.json   # 編集する
sudo cp deploy/dcswebgca.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now dcswebgca
```

HTTPS で出す場合は `deploy/nginx-gca.conf` (nginx) か、Caddy なら:

```caddy
redir /gca /gca/
handle_path /gca/* {
    reverse_proxy dcs-web-gca:8080
}
```

## 誘導ロジック

滑走路末端を原点、進入コースを軸とした座標系で各機について計算する:

- **RNG**: 末端までの水平距離 (nm)
- **AZ DEV**: 進入コースからの方位偏差 (deg, R/L)
- **GS DEV**: グライドパス角に対する仰角偏差 (deg, HIGH/LOW)
- **GP ALT**: その距離でのグライドパス上の高度 (ft)
- **Guidance**: `ON COURSE / FLY LEFT / FLY RIGHT` × `ON GLIDEPATH / COMING HIGH / COMING LOW`
- **Talk-down**: 初回・偏差状態の変化時・15 秒ごとに PAR 型の誘導文を生成

既定のしきい値は方位 ±0.8°、グライドパス ±0.4°。

## ライセンス

MIT
