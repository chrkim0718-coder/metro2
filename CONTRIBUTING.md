# Contributing

Issues and pull requests in English or Japanese are welcome. A short report with the station, direction and camera view is often enough to reproduce a problem.

**Interested in New York or another city?** Start with [one station pair or one asset](docs/adding-a-city.md). Tokyo is the only playable network today.

## Run a local copy

Use Node.js 24 and a browser with WebGL 2. From the repository root, run each command in order.

```sh
npm ci
npm test
npm run build
npm start
```

Open [the local game](http://127.0.0.1:5287/). The server uses the built files. After a source change, stop it, rebuild and restart it.

## Check a change

For cab changes, run `npm run test:cab` with Chromium or Chrome installed. This checks the English and Japanese instrument textures across the network. In the game, confirm that changing languages on the map updates the same cab and the platform stop sign when you resume.

1. Start at Ginza (`AY09`) toward Asakusa. Choose **Ride** or **乗車する**. Watch the doors close and the train leave for Kyobashi.
2. Press **1** for the cab, **2** for the passenger area or **4** for an exterior view. Press **C** to switch between riding and driving. Press **G** to check the train on the map.
3. For a route, train or platform change, try the affected section in both directions. Check the platform edge, door side and signs. For a visual change, compare screenshots from the same view and lighting. For audio or motion, include a short clip if possible.

In the pull request, explain what changed, how to reproduce it, which checks passed and what remains untested. Include the browser and device for graphics or performance reports. Keep unrelated changes separate.

## Interface translations

Keep English and Japanese text together with the helpers in `src/i18n.ts`. Resolve labels when drawing the page or HUD so the map switch works without restarting a trip. Keep original station names and routing keys intact. For a UI change, try both `?lang=en` and `?lang=ja`, including a narrow screen and a long station name such as Nishi-shinjuku-gochome.

## Assets and data

For each contribution, identify the creator, source, license or permission, required credit and edits. For a dataset, also record the release date, units and conversion steps. If redistribution rights are unclear, share a source link and describe the asset before uploading any files.

Keep the fictional operator and line names in gameplay and the original provider names in credits. Leave out credentials, personal information, build output and local caches. Use small synthetic examples when testing a new feed.
