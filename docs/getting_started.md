# Getting Started

This section covers installation and package choice. For viewer usage (NAD, SLD, Network Map), see the {doc}`tutorials/index`.

## Packages



|Package   | Latest |  Usage |
|---| --- |---|
| `@powsybl/network-viewer-core`  | [![npm](https://img.shields.io/npm/v/@powsybl/network-viewer-core.svg)](https://www.npmjs.com/package/@powsybl/network-viewer-core){target=_blank}|   Core viewers (NAD + SLD)|
| `@powsybl/network-map-layers `| [![npm](https://img.shields.io/npm/v/@powsybl/network-viewer-core.svg)](https://www.npmjs.com/package/@powsybl/network-map-layers){target=_blank}|   Deck.gl layers for map integration|
| `@powsybl/network-viewer` | [![npm](https://img.shields.io/npm/v/@powsybl/network-viewer-core.svg)](https://www.npmjs.com/package/@powsybl/network-viewer){target=_blank}|   Full package with all viewers including NetworkMap|

- Core viewers (NAD / SLD)
```bash
npm install @powsybl/network-viewer-core
```

- Map layers
```bash
npm install @powsybl/network-map-layers
```

- Full React package
```bash
npm install @powsybl/network-viewer
```

`@powsybl/network-viewer` expects React peer dependencies: `react`, `react-dom`, `react-intl`, `@mui/material`, `@mui/icons-material`, `@emotion/styled`.


```javascript
import { NetworkAreaDiagramViewer, SingleLineDiagramViewer } from '@powsybl/network-viewer-core';
import { LineLayer, SubstationLayer, MapEquipments, GeoData } from '@powsybl/network-map-layers';
import { NetworkMap } from '@powsybl/network-viewer';
```

## Prerequisites
- **Node.js** 24+ (see `.nvmrc` in the repository)
- **Diagram inputs** for NAD/SLD: an SVG and its metadata JSON, usually produced by [powsybl-diagram](https://github.com/powsybl/powsybl-diagram)

## Explore examples from the repository

### Library demo (local sources)
The root `demo/` app is intended for library development. It imports viewers from local sources (not to published npm builds):

```bash
npm install
npm start
```

### Standalone example apps (published packages)
Apps under `demo/examples/` installed `@powsybl/network-viewer-core` (and related
packages) from npm, like an external project. Prefer these apps when following the tutorials: they match the install steps described there.
```text
// demo/examples/nad-sld-viewers-app
// demo/examples/network-map-app
```