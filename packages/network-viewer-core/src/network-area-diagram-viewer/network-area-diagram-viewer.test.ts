/**
 * Copyright (c) 2024, RTE (http://www.rte-france.com)
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */

import { NadViewerParametersOptions } from './nad-viewer-parameters';
import { NetworkAreaDiagramViewer } from './network-area-diagram-viewer';
import { BusNodeMetadata, NodeMetadata, TextNodeMetadata } from './diagram-metadata';
import * as SvgUtils from './svg-utils';
import { Point, SVG } from '@svgdotjs/svg.js';
import * as DiagramUtils from './diagram-utils';
import { EdgeMetadata } from './diagram-metadata';
import * as MetadataUtils from './metadata-utils';
import { EdgeType } from './diagram-types';

describe('Test network-area-diagram-viewer', () => {
    const container: HTMLDivElement = document.createElement('div');
    // SVG aren't loaded properly in DOM with Vitest. Has to be enriched...
    test('nad creation', () => {
        const container: HTMLDivElement = document.createElement('div');

        const nadViewerParametersOptions: NadViewerParametersOptions = {
            minWidth: 0,
            minHeight: 0,
            maxWidth: 0,
            maxHeight: 0,
            enableDragInteraction: false,
            enableLevelOfDetail: false,
            addButtons: false,
            onMoveNodeCallback: null,
            onMoveTextNodeCallback: null,
            onSelectNodeCallback: null,
            onToggleHoverCallback: null,
            onRightClickCallback: null,
        };
        const nad: NetworkAreaDiagramViewer = new NetworkAreaDiagramViewer(
            container,
            '',
            null,
            nadViewerParametersOptions
        );

        nad.moveNodeToCoordinates('', 0, 0);
        expect(container.getElementsByTagName('svg').length).toBe(0);
        expect(nad.getContainer().outerHTML).toBe('<div></div>');
        expect(nad.getSvgContent()).toBe('');
    });

    describe('hover cursors', () => {
        function createViewer(options: NadViewerParametersOptions = {}) {
            const nad = new NetworkAreaDiagramViewer(document.createElement('div'), '', null, options);
            const ownerDocument = document.implementation.createHTMLDocument();
            nad.svgDiv = ownerDocument.createElement('div');
            nad.svgDraw = SVG().addTo(nad.svgDiv);
            const rect = nad.svgDraw.rect.bind(nad.svgDraw);
            // Explicit dimensions avoid svg.js calling getBBox, which jsdom does not implement.
            vi.spyOn(nad.svgDraw, 'rect').mockImplementation(() => rect(0, 0));
            nad.svgDraw.node.innerHTML = `
                <g class="nad-vl-nodes"><g id="node"><circle/></g></g>
                <g class="nad-branch-edges"><g id="edge"><path/></g></g>
            `;
            nad.svgDraw.node.addEventListener('mouseover', (event) => nad['onHover'](event));
            nad.svgDraw.node.addEventListener('mousemove', (event) => nad['onMouseMove'](event));
            return nad;
        }

        test.each<{
            name: string;
            selector: string;
            options: NadViewerParametersOptions;
            cursor: string | undefined;
        }>([
            {
                name: 'dragging takes priority over selection and context menus',
                selector: 'circle',
                options: {
                    enableDragInteraction: true,
                    onSelectNodeCallback: vi.fn(),
                    onToggleHoverCallback: vi.fn(),
                    onRightClickCallback: vi.fn(),
                },
                cursor: 'grab',
            },
            {
                name: 'selection takes priority over context menus',
                selector: 'circle',
                options: {
                    onSelectNodeCallback: vi.fn(),
                    onToggleHoverCallback: vi.fn(),
                    onRightClickCallback: vi.fn(),
                },
                cursor: 'pointer',
            },
            {
                name: 'hover callback enables context menus',
                selector: 'circle',
                options: { onToggleHoverCallback: vi.fn() },
                cursor: 'context-menu',
            },
            {
                name: 'right-click callback enables context menus',
                selector: 'path',
                options: { onRightClickCallback: vi.fn() },
                cursor: 'context-menu',
            },
            {
                name: 'selection does not apply to edges',
                selector: 'path',
                options: { onSelectNodeCallback: vi.fn(), onRightClickCallback: vi.fn() },
                cursor: 'context-menu',
            },
            {
                name: 'dragging disables context-menu cursors even on non-draggable edges',
                selector: 'path',
                options: { enableDragInteraction: true, onRightClickCallback: vi.fn() },
                cursor: undefined,
            },
            {
                name: 'non-selectable edges keep the default cursor',
                selector: 'path',
                options: { onSelectNodeCallback: vi.fn() },
                cursor: undefined,
            },
            {
                name: 'no interactions keep the default cursor',
                selector: 'circle',
                options: {},
                cursor: undefined,
            },
            {
                name: 'non-hoverable background keeps the default cursor',
                selector: 'svg',
                options: { enableDragInteraction: true, onRightClickCallback: vi.fn() },
                cursor: undefined,
            },
        ])('$name', ({ selector, options, cursor }) => {
            const nad = createViewer(options);
            const target = nad.svgDiv.querySelector(selector)!;
            target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

            expect(nad.cursorOverlayRect?.style.cursor).toBe(cursor);
            expect(nad.svgDiv.querySelectorAll('rect')).toHaveLength(cursor ? 1 : 0);
        });

        test('hovering does not replace an existing interaction cursor', () => {
            const nad = createViewer({ enableDragInteraction: true });
            nad['attachCursorOverlay']('grabbing');
            const overlay = nad.cursorOverlayRect;

            nad.svgDiv.querySelector('circle')!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

            expect(nad.cursorOverlayRect).toBe(overlay);
            expect(overlay?.style.cursor).toBe('grabbing');
        });

        test('hit-testing through the overlay preserves hover until the pointer leaves its tolerance', () => {
            const nad = createViewer({ onToggleHoverCallback: vi.fn(), hoverPositionPrecision: 10 });
            const circle = nad.svgDiv.querySelector('circle')!;
            const node = circle.parentElement;
            circle.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 20, clientY: 20 }));
            const overlay = nad.cursorOverlayRect!;
            const elementFromPoint = vi.fn<Document['elementFromPoint']>(() => {
                expect(overlay.style.pointerEvents).toBe('none');
                return circle;
            });
            nad.svgDiv.ownerDocument.elementFromPoint = elementFromPoint;

            overlay.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 50, clientY: 50 }));
            expect(nad.hoveredElement).toBe(node);
            overlay.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 100, clientY: 100 }));
            expect(elementFromPoint).toHaveBeenLastCalledWith(100, 100);
            expect(overlay.style.pointerEvents).toBe('all');
            expect(nad.hoveredElementPosition).toEqual(new Point(100, 100));
            expect(nad.cursorOverlayRect).toBe(overlay);

            elementFromPoint.mockReturnValue(null);
            overlay.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 105, clientY: 100 }));
            expect(nad.cursorOverlayRect).toBe(overlay);

            overlay.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 111, clientY: 100 }));
            expect(nad.hoveredElement).toBeNull();
            expect(nad.cursorOverlayRect).toBeNull();
            expect(overlay.parentNode).toBeNull();
        });

        test('hit-testing restores pointer events if elementFromPoint throws', () => {
            const nad = createViewer();
            nad['attachCursorOverlay']('move');
            const overlay = nad.cursorOverlayRect!;
            nad.svgDiv.ownerDocument.elementFromPoint = () => {
                throw new Error('Hit-testing failed');
            };
            const event = new MouseEvent('mousemove');
            Object.defineProperty(event, 'target', { value: overlay });

            expect(() => nad['getMouseEventTarget'](event)).toThrow('Hit-testing failed');
            expect(overlay.style.pointerEvents).toBe('all');
        });
    });

    test('bus legend should not be generated when empty', () => {
        const nadViewer: NetworkAreaDiagramViewer = new NetworkAreaDiagramViewer(container, '', null, null);
        const textNode: TextNodeMetadata = {
            svgId: '0-textnode',
            equipmentId: 'EQUIPMENT_ID_0',
            vlNode: '0',
            shiftX: 0,
            shiftY: 0,
            connectionShiftX: 0,
            connectionShiftY: 0,
        };
        const node: NodeMetadata = {
            svgId: '0',
            equipmentId: 'EQUIPMENT_ID_0',
            x: 0,
            y: 0,
        };
        const busNodes: BusNodeMetadata[] = [
            busNode(0, '400 kV'), // no empty legend
            busNode(1, ''), // empty legend
        ];
        const legendBox = nadViewer['createLegendBox'](textNode, busNodes, node);
        const buses = legendBox?.querySelectorAll('.nad-bus-descr');
        expect(buses).toBeDefined();
        if (!buses) throw new Error('buses should be defined');
        expect(buses.length).toEqual(1); // only one Bus legend displayed since is not empty
        expect(buses[0]?.textContent).toEqual('400 kV');
    });

    test('moveNodeToCoordinates with the same position must not change edge connections', () => {
        // Minimal SVG: extracted from nad-scada.svg: 1 VL node (id '0') and 1 3wt edge (id '16') with its polyline.
        const svgContent = `<svg width="100" height="100" viewBox="-512.98 -717.87 1172.34 1320.65" xmlns="http://www.w3.org/2000/svg">
          <g class="nad-vl-nodes">
            <g transform="translate(189.53,123.47)" id="0"></g>
          </g>
          <g class="nad-3wt-edges">
            <g id="16"><polyline class="nad-edge-path" points="173.73,100.97 -8.21,-210.51"/></g>
          </g>
        </svg>`;
        // Minimal metadata, extracted from nad-scada_metadata.json
        const metadata = {
            nodes: [
                { svgId: '0', equipmentId: 'vl', x: 189.53, y: 123.47 },
                { svgId: '15', equipmentId: 't3wt', x: -39.15, y: -202.32, type: 'THREEWT' },
            ],
            busNodes: [],
            edges: [
                {
                    svgId: '16',
                    equipmentId: 't3wt',
                    node1: '0',
                    node2: '15',
                    busNode1: '3',
                    busNode2: '15',
                    type: 'ThreeWtEdge',
                    side: 'ONE',
                },
            ],
        };
        const nad: NetworkAreaDiagramViewer = Object.assign(Object.create(NetworkAreaDiagramViewer.prototype), {
            container: Object.assign(container, { innerHTML: svgContent }),
            svgDiv: Object.assign(container, { innerHTML: svgContent }),
            svgContent: svgContent,
            diagramMetadata: metadata,
            svgParameters: { getInterAnnulusSpace: () => 0 },
            edgeAngles1: new Map(),
        });
        vi.spyOn(SvgUtils, 'getPosition').mockReturnValue(new Point(10, 10));
        vi.spyOn(DiagramUtils, 'getVoltageLevelCircleRadius').mockReturnValue(1);
        vi.spyOn(MetadataUtils, 'getEdgeType').mockReturnValue(EdgeType.THREE_WINDINGS_TRANSFORMER);
        const edge = metadata.edges.find((e: EdgeMetadata) => e.svgId === '16')!;
        const vlNode = metadata.nodes.find((n) => n.svgId === edge.node1)!;
        const edgeBefore = getEndPoint(nad, edge.svgId);
        // When: move the node to its current coordinate
        nad.moveNodeToCoordinates(vlNode.equipmentId, vlNode.x, vlNode.y);
        // Then
        const edgeAfter = getEndPoint(nad, edge.svgId);
        expect(edgeAfter.x).toEqual(edgeBefore.x);
        expect(edgeAfter.y).toEqual(edgeBefore.y);
    });

    function getEndPoint(nad: NetworkAreaDiagramViewer, edgeSvgId: string) {
        const polyline = nad
            .getContainer()
            .querySelector<SVGPolylineElement>(`[id='${edgeSvgId}'] polyline.nad-edge-path`);
        const coords = (polyline?.getAttribute('points') ?? '').trim().split(/[ ,]+/).map(Number);
        return { x: coords.at(2)!, y: coords.at(3)! };
    }
});

function busNode(index: number, legend: string): BusNodeMetadata {
    return {
        equipmentId: 'EQUIPMENT_ID_0',
        index: index,
        nbNeighbours: 0,
        svgId: '',
        vlNode: '0',
        legend,
    };
}
