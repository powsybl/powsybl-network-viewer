/*
 * Copyright © 2026, RTE (http://www.rte-france.com)
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NetworkAreaDiagramViewer, SingleLineDiagramViewer } from '@powsybl/network-viewer-core';

async function mainNAD() {
    const container = document.getElementById('nad');
    const svgContentLink =
        'https://raw.githubusercontent.com/powsybl/powsybl-network-viewer/main/demo/src/diagram-viewers/data/nad-four-substations.svg';
    const metadataLink =
        'https://raw.githubusercontent.com/powsybl/powsybl-network-viewer/main/demo/src/diagram-viewers/data/nad-four-substations_metadata.json';
    const svgContent = await fetch(svgContentLink).then((r) => r.text());
    const metadata = await fetch(metadataLink).then((r) => r.json());
    const viewer = new NetworkAreaDiagramViewer(container, svgContent, metadata, {
        enableDragInteraction: true,
        addButtons: true,
    });
    console.log('NAD Viewer initialized', viewer);
}

async function mainSLD() {
    const container = document.getElementById('sld');
    const svgContentLink =
        'https://raw.githubusercontent.com/powsybl/powsybl-network-viewer/main/demo/src/diagram-viewers/data/sld/sld-example.svg';
    const metadataLink =
        'https://raw.githubusercontent.com/powsybl/powsybl-network-viewer/main/demo/src/diagram-viewers/data/sld/sld-example_metadata.json';
    const svgContent = await fetch(svgContentLink).then((r) => r.text());
    const metadata = await fetch(metadataLink).then((r) => r.json());
    const viewer = new SingleLineDiagramViewer(
        container,
        svgContent,
        metadata,
        'voltage-level',
        500,
        600,
        1000,
        1200,
        () => {},
        null,
        null,
        null,
        'lightblue',
        null
    );
    console.log('SLD Viewer initialized', viewer);
}

mainNAD().catch((reason) => console.error('NAD errors: ', reason));
mainSLD().catch((reason) => console.error('SLD errors: ', reason));
