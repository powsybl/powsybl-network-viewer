/*
 * Copyright © 2026, RTE (http://www.rte-france.com)
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { createRoot } from 'react-dom/client';
import {
    GeoData,
    MapEquipments,
    // eslint-disable-next-line no-unused-vars -- JSX usage
    NetworkMap,
} from '@powsybl/network-viewer';
import { setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
setWorkerUrl(workerUrl);

// 1) Equipment
const mapEquipments = new MapEquipments();
mapEquipments.updateSubstations(
    [
        { id: 'S1', name: 'Substation 1', voltageLevels: [{ id: 'VL1', nominalV: 400, substationId: 'S1' }] },
        { id: 'S2', name: 'Substation 2', voltageLevels: [{ id: 'VL2', nominalV: 400, substationId: 'S2' }] },
    ],
    true
);
mapEquipments.updateLines(
    [
        {
            id: 'L1',
            name: 'Line 1',
            voltageLevelId1: 'VL1',
            voltageLevelId2: 'VL2',
            terminal1Connected: true,
            terminal2Connected: true,
            p1: 100,
            p2: -98,
            i1: 200,
            i2: 195,
        },
    ],
    true
);
// 2) Coordinates (ids must match mapEquipments)
const geoData = new GeoData(new Map(), new Map());
geoData.setSubstationPositions([
    { id: 'S1', coordinate: { lat: 48.85, lon: 2.35 } },
    { id: 'S2', coordinate: { lat: 48.87, lon: 2.37 } },
]);
createRoot(document.getElementById('network-map-flex-container')).render(
    <div style={{ position: 'relative', width: '100%', height: 480 }}>
        <NetworkMap mapEquipments={mapEquipments} geoData={geoData} mapTheme="light" />
    </div>
);
