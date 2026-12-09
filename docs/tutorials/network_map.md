# Network Map layers

Display substations and lines on a geographic map.

This tutorial uses the React component `NetworkMap` from `@powsybl/network-viewer`.

If you already have your own Deck.gl / MapLibre stack, you can instead use the
low-level layers from `@powsybl/network-map-layers`

## Packages

| Package| Goal  | Entry point |
| --- | --- | --- |
| `@powsybl/network-viewer` | Ready-made React map| `NetworkMap` |
| `@powsybl/network-map-layers`  | Build your own map with Deck.gl | `LineLayer`, `SubstationLayer`, … |

## Set up the project

`NetworkMap` needs a React app and matching peer dependencies.

```bash
npm create vite@latest network-map-app -- --template react
cd network-map-app
npm install
npm install @powsybl/network-viewer
```

Install the peer dependencies required by `@powsybl/network-viewer`

```bash
npm install react-intl@^7.1.6 @mui/material@^9.4.0 @mui/icons-material@^9.4.0 @emotion/styled@^11.14.0
npm install maplibre-gl
```

```{note}
From **v3.9.0**, `@powsybl/network-viewer` requires **Material UI v9**
(`@mui/material` / `@mui/icons-material` ≥ 9.4.0) and a one-time MapLibre
worker setup in bundlers (Vite, webpack, …). See the
[Migration guide v3.9.0](https://github.com/powsybl/powsybl-network-viewer/wiki/Migration-guide-v3.9.0).
```

## Create the map

`main.jsx`

Before rendering `NetworkMap`, make sure that the MapLibre worker was configured (required
with Vite and other bundlers since MapLibre v6 / network-viewer **v3.9.0**):
```javascript
import { setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
setWorkerUrl(workerUrl);
```

```jsx
import { NetworkMap } from '@powsybl/network-viewer';

<div style={{ position: 'relative', width: '100%', height: 480 }}>
  <NetworkMap />
</div>
```

TODO ...

```{include} ../_includes/see_also.md
```