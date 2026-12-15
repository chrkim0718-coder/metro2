# Proposing another city

The game currently loads a single Tokyo network. There is no city selector, asset importer or drop-in route format. A small, independently testable contribution makes it easier to agree on the conventions before building a whole line.

## A first contribution for New York

Pick one of these starting points.

- **Route data.** Propose two consecutive stops on one service. Give both directions, stable stop and platform IDs, travel order, coordinates and their reference system, approximate distance, and the door side facing forward. Mark estimates. If express and local trains share the area, say which service the example follows.
- **Rolling stock.** Share a dimensioned sketch or a preview of one car. Include car length, body width, floor height, track gauge, door centers and clear door width in metres. For a model, include the scale, axes, origin, triangle count and texture sizes.
- **Code.** Add a small test that separates a service identifier from its displayed label. For example, Tokyo already uses the internal key `A`. A New York service displaying the letter A needs its own identity. A test can use fictional coordinates and two distinct city IDs.

Describe the source and reuse terms in the [contribution notes](../CONTRIBUTING.md#assets-and-data). For a route proposal, a table in an issue is enough to start.

## Where Tokyo is built in

| Area | What to account for |
| --- | --- |
| Route identity | `src/lines.ts` enumerates the routes and branch, line speeds, acceleration and home stops. `src/identity.ts` translates identifiers for the screen. Ginza has the internal code `G09` on route `G` and appears as `AY09`. Station names alone cannot identify a visit. The same station occurs twice on the Oedo route. |
| Map | `public/data/rail.json` stores stops and a path of `[x, y, d]` points. The horizontal axes point east and south. The distance `d` follows the published route kilometrage in metres. `src/city.ts` uses local Mercator coordinates centered on 139.75° E, 35.68° N. `src/map.ts` sets the initial view and pan limits. A new origin also needs matching map and scenery data. |
| Track | `public/data/courses.json` holds separate forward and reverse tracks. `src/course.ts` reads each path as `[x, z, d]` in metres, with east along +X, north along −Z and elevation along +Y. Track distance increases in travel order in **both** directions. Each stop's `i` refers back to the original route stop index. The door side is `-1` for left and `1` for right. |
| Scene and fleet | `src/train/fleet.ts` supplies car dimensions and door positions. `src/scene/station.ts` places platform doors from the same positions. Review `src/scene/way.ts` and `src/scene/traffic.ts` for tunnel clearance and the side of opposing traffic. Fleet sound parameters live in `public/audio/rail.js`. |
| Service | `server/rail.mjs`, `server/feeds.mjs` and `server/live.mjs` map source records to stops and distinguish observations from estimates. `server/timetable.mjs` assumes Japan time and a 03:00 service-day boundary. A New York adapter would need local calendars, daylight-saving transitions and an explicit rule for overnight service. |

## A distance check

Ginza to Kyobashi measures 700 m on the route map, about 733 m on the forward track and 735 m on the reverse track. `Course.chainage()` converts the train's progress between those stops to map distance. The midpoint in each direction maps to 7,450 m from the start of the route. For a new segment, check both endpoints and the midpoint in both directions.
