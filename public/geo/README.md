# Country shapes for the analytics map

`world-110m.json` holds the outlines of 174 countries for the world map in
`components/charts/WorldMap.tsx`. It is served as a static file and fetched
once, the first time a map is shown. No map tiles, no third-party requests.

## Source and licence

- Shapes: [world-atlas](https://github.com/topojson/world-atlas) 2.0.2,
  `countries-110m.json`, ISC licence (Copyright 2013-2019 Michael Bostock).
- world-atlas is built from [Natural Earth](https://www.naturalearthdata.com/)
  1:110m Admin 0 country boundaries, which are in the public domain.
- Country names and ISO 3166-1 alpha-2 codes: the table in `lib/geo-names.ts`.

## How it is generated

world-atlas is not a dependency of the app. Download it anywhere outside the
repository and point the generator at it:

```bash
npm pack world-atlas@2.0.2 && tar -xzf world-atlas-2.0.2.tgz
npx tsx scripts/geo/build-world.ts package/countries-110m.json
```

`scripts/geo/build-world.ts` decodes the topology into plain rings, drops
Antarctica, cuts the rings that cross the antimeridian (Russia, Fiji) in two,
folds N. Cyprus into Cyprus and Somaliland into Somalia (the countries IP
location providers report them as), adds names and alpha-2 codes, rounds
coordinates to 0.05° and delta-encodes them. The run is deterministic:
the same input gives the same bytes.

## Format

```jsonc
{
  "v": 1,
  "source": "…",
  "precision": 20,          // integer units per degree
  "countries": [
    {
      "id": "356",          // ISO 3166-1 numeric (Kosovo, which has none: "983")
      "code": "IN",         // ISO 3166-1 alpha-2 (Kosovo: "XK")
      "name": "India",
      "rings": [[x0, y0, dx1, dy1, dx2, dy2, …]]
    }
  ]
}
```

Each ring is a flat array of integers: the first point, then the difference to
each next point, in units of 1/`precision` degrees (x = longitude, y =
latitude). Rings close implicitly. Holes are ordinary rings, so fill with the
even-odd rule. `decodeWorld` in `lib/geo-map.ts` reads the file.

Size: about 67 KB raw, 23 KB gzipped. `tests/geo-map.test.ts` fails if the file
grows past 100 KB or stops matching the table in `lib/geo-names.ts`.

Places too small to have a shape at this scale (Singapore, Hong Kong, Bahrain,
Maldives, Mauritius and about 70 more) are not in this file. The map draws them
as dots at the positions listed in `lib/geo-names.ts`.
