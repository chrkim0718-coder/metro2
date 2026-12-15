# 車両モデルと確認方法

車両は Three.js 用に独自に組み立てた立体モデル。長さの単位は m。各号車の原点をレール上面の車体中央に置き、進行方向を −Z、上を +Y、左を −X とした。編成の配置、線路の高低差と曲率、駅の光源、前照灯の照射は `src/scene/` 側で扱う。

## 代表編成

| 路線 | 形式 | 両数 | 1両分のピッチ | 片側の扉 | 軌間 |
| --- | --- | ---: | ---: | ---: | ---: |
| 銀座 | 1000系 | 6 | 16 | 3 | 1.435 |
| 丸ノ内・方南町支線 | 2000系 | 6 | 18 | 3 | 1.435 |
| 日比谷 | 13000系 | 7 | 20 | 4 | 1.067 |
| 東西 | 15000系 | 10 | 20 | 4 | 1.067 |
| 千代田 | 16000系 | 10 | 20 | 4 | 1.067 |
| 有楽町 | 17000系 | 10 | 20 | 4 | 1.067 |
| 半蔵門 | 18000系 | 10 | 20 | 4 | 1.067 |
| 南北 | 9000系 | 8 | 20 | 4 | 1.067 |
| 副都心 | 17000系 | 8 | 20 | 4 | 1.067 |
| 浅草 | 5500形 | 8 | 18 | 3 | 1.435 |
| 三田 | 6500形 | 8 | 20 | 4 | 1.067 |
| 新宿 | 10-300形 | 10 | 20 | 4 | 1.372 |
| 大江戸 | 12-600形 | 8 | 16.5 | 3 | 1.435 |

系列・代表編成・公称長・軌間を実車に合わせている。各線に所属する全形式や乗り入れ会社の車両は網羅していない。車体に付けた番号は外観を表現するための代表例。実際に運用中の編成番号や、当日の直通車の形式を保証しない。ゲーム内の号車は進行方向の先頭から数える。

## 寸法と表現の範囲

- `src/train/fleet.ts` の `length` は線路上で隣接する車体中心を配置する公称間隔。先頭車特有の長さの差は省略した。`height` は車体の屋根までを基準とし、搭載機器や上昇したパンタグラフを含まない。架線の高さはゲーム内の頭上空間に合わせた設定。
- 車体幅、床面高、乗降口の位置・幅、前面形状は公開諸元と写真から近似した。東西線では 1.8 m のワイドドア、大江戸線では床面 0.8 m の小型車体と進行方向右側の運転台を採用。先頭・中間・後尾車で乗降口の中心位置を統一し、ホームドアの配置にも使う。
- 乗務員室、客室、車輪と台車、集電装置、側面帯、ガラス、行先表示をコードで作成。椅子の布、塗装、金属、床面は手続き型テクスチャとシェーダーで表現した。窓の反射は環境マップと室内形状の近似を併用している。計器のレイアウトや操作系、紙の停車駅表や広告はゲーム用の再構成で、実車の運転手順を再現する用途には使えない。
- 客室の液晶、運転台の速度・制限速度表示、戸閉表示、操作ハンドルはゲーム内の走行状態に連動する。駅名と停車駅表には、その行程に渡された駅名・駅番号・停車順を使う。時刻表や運行情報を取得する処理は車両側にはない。

## 座席

座面の生成コードは `scripts/train/cushion.py` です。ゲームでは同梱の `src/train/cushion-data.ts` を使います。

## 主な参考資料

- [東京メトロの営業車両一覧](https://www.tokyometro.jp/corporate/enterprise/passenger_rail/cars/working/index.html)と各形式の主要諸元表。[銀座線1000系の諸元](https://www.tokyometro.jp/corporate/enterprise/passenger_rail/cars/working/ginza_1000/pdf/specifications.pdf)、[東西線15000系のワイドドア](https://www.tokyometro.jp/corporate/enterprise/passenger_rail/cars/working/tozai_15000/index.html)、[南北線9000系の8両編成化](https://www.tokyometro.jp/news/2023/216796.html)。
- [東京都交通局の路線・車両規格](https://www.kotsu.metro.tokyo.jp/about/service/subway.html)と[車両形式図](https://www.kotsu.metro.tokyo.jp/about/koukai/vehicle_outline/model_diagram/)。[浅草線5500形](https://www.kotsu.metro.tokyo.jp/about/koukai/vehicle_outline/asakusa_5500.pdf)、[三田線6500形](https://www.kotsu.metro.tokyo.jp/about/koukai/vehicle_outline/mita_6500.pdf)、[新宿線10-300形](https://www.kotsu.metro.tokyo.jp/about/koukai/vehicle_outline/shinjuku_10-300_03.pdf)、[大江戸線12-600形](https://www.kotsu.metro.tokyo.jp/about/koukai/vehicle_outline/oedo_12-600_0304.pdf)。
- 日本地下鉄協会の[東京メトロ車両ガイド](https://www.jametro.or.jp/subway/japan/tmetro/guide.html)と[都営地下鉄車両ガイド](https://www.jametro.or.jp/subway/japan/tokyo/guide.html)。
- [Wikimedia Commons](https://commons.wikimedia.org/) の実車写真は造形の目視参考に使用。写真そのものはモデルや配布用テクスチャに使用していない。車内の横長広告8点は `public/art/car-ads.png`、駅の正方形広告4点は `public/art/posters.png`。写真と本文を広告ごとに組み、掲出箇所に合わせて原稿を作り分けた。
