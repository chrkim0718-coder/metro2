# 走行音と車内の音

実際に日比谷線の車内や東京都内で収録された音を、車輪・モーター・ドアの動きに合わせて再構成しています。音の聞こえ方は号車や視点でも変わります。音声は同梱しているため、運行情報の配信が止まっても再生できます。

## 車両と走行状態に応じた変化

- **加速・惰行・制動**　車輪の回転と駆動系の違いに応じてモーターの倍音、歯車の音、インバーターの音程を変えます。力行の強さに合わせて音を立ち上げ、減速中は回生音を下げながら、停車直前に摩擦音と空気の抜ける音を重ねます。大江戸線はリニアモーター用の音を合成し、歯車の音は加えていません。
- **車輪**　選択中の車両の前後の台車と隣の車両の車軸が、仮想のレール継ぎ目を越える時に衝撃音を出します。車速、曲率、駅付近の位置によって間隔、響き、強さを変えます。
- **扉**　ドアチャイム、摺動、戸当たり、施錠音をシミュレーションの時刻に合わせます。ホームがある側を強く鳴らし、開扉量に応じてホームの環境音が入ります。
- **空間と位置**　客室、窓際、運転台、車外、前面で風切り音や高音域の減衰を変えます。選択号車がトンネルを出入りすると反射音が変化します。対向列車の音は編成長、聞き手の位置、相対速度に応じて音量と音程を変えます。

駆動系の音作りは、[東京メトロの車両資料](https://www.tokyometro.jp/corporate/enterprise/passenger_rail/cars/working/index.html)、[1000系の仕様](https://www.tokyometro.jp/corporate/enterprise/passenger_rail/cars/working/ginza_1000/pdf/specifications.pdf)、[15000系の仕様](https://www.tokyometro.jp/corporate/enterprise/passenger_rail/cars/working/tozai_15000/pdf/specifications.pdf)、[日本地下鉄協会の都営車両ガイド](https://www.jametro.or.jp/subway/japan/tokyo/guide.html)を参考にしました。車両ごとの周波数や変調点は試聴しながら合わせた近似です。トンネルの残響や継ぎ目の位置も音響演出用のモデルです。

## 録音素材とライセンス

以下の4点は、各作者がFreesoundで[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.ja)として公開した環境録音です。

| 作者 | 原音 | 使用箇所 |
| --- | --- | --- |
| manuke | [Tokyo - Train Interior](https://freesound.org/people/manuke/sounds/315896/) | 日比谷線の車内で収録された扉のチャイム、戸当たり、空気音、走行音 |
| RutgerMuller | [Japan Tokyo Station Footsteps Train](https://freesound.org/people/RutgerMuller/sounds/364894/) | 駅の足音、ホームの空気感、対向列車の通過音 |
| RutgerMuller | [Japan Tokyo Hamamatsuchou Train Trip 1](https://freesound.org/people/RutgerMuller/sounds/364883/) | 車輪音、きしみ、走行中の車体の響き、接触器や扉の音 |
| LamaMakesMusic | [Train 1 Arrival Outside Screech Steam](https://freesound.org/people/LamaMakesMusic/sounds/420655/) | 低速時のブレーキ音に重ねる金属の摩擦音 |

公開されている高音質MP3からアナウンスや発車メロディーを避けて23の区間を選び、帯域・左右バランス・音量を調整し、ループの継ぎ目をクロスフェードしました。配布素材は `public/audio/field.wav`（24 kHz、16 bit、2チャンネル）と `public/audio/regions.json` です。

## 実装と検証

`src/audio.ts` が走行状態を受け取り、`public/audio/rail.js` がWeb AudioのAudioWorkletで音を合成します。AudioWorkletを使えない環境では、利用できる場合に限りScriptProcessorによる互換再生を試みます。

| コマンド | 確認・再作成の内容 |
| --- | --- |
| `node --test tests/audio.test.mjs` | 全路線の音量範囲、速度とモーター周波数、車軸の通過、選択号車、停車と戸扱い、消音・一時停止・復帰 |
| `node scripts/audio/render.mjs` | 丸ノ内線の試聴ファイルを再作成 |
| `node scripts/audio/render.mjs meet` | すれ違いの試聴ファイルを再作成 |

Chromeのオフライン音声出力では、消音中と一時停止中の安定区間がいずれも無音になり、復帰後に音が戻ることを確認しました。丸ノ内線の試聴音声は全区間を試聴し、初期音量74%で統合ラウドネス約−23.2 LUFS、4倍オーバーサンプリングで推定したトゥルーピーク約−4.9 dBTPでした。利用者のスピーカーやヘッドホンでの聞こえ方は未確認です。
