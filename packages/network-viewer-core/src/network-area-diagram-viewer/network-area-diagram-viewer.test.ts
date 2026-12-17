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
import { Point } from '@svgdotjs/svg.js';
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

    test('hovering a three-winding transformer node highlights its windings and clears the highlight on leave', () => {
        const svgDiv = document.createElement('div');
        svgDiv.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><g class="nad-3wt-nodes">
            <g id="transformer"><circle class="nad-winding"/><circle class="nad-winding"/></g>
        </g></svg>`;
        const callback = Object.assign(vi.fn(), { cancel: vi.fn() });
        const toggleHover = vi.fn();
        const hidePreview = vi.fn();
        const position = new Point(10, 20);
        const getMousePosition = vi.fn().mockReturnValue(position);
        const nad: NetworkAreaDiagramViewer = Object.assign(Object.create(NetworkAreaDiagramViewer.prototype), {
            svgDiv,
            diagramMetadata: { nodes: [{ svgId: 'transformer', equipmentId: 't3wt', type: 'THREEWT' }], edges: [] },
            hoverPositionPrecision: 0,
            getMousePosition,
            debounceToggleHoverCallback: callback,
            onToggleHoverCallback: toggleHover,
            hideEdgePreviewPoints: hidePreview,
        });
        const transformer = svgDiv.querySelector<SVGElement>('#transformer')!;
        const winding = svgDiv.querySelector<SVGElement>('.nad-winding')!;
        svgDiv.addEventListener('mouseover', (event) => nad['onHover'](event));
        svgDiv.addEventListener('mousemove', (event) => nad['handleHoverCallBack'](event));
        winding.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        winding.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));

        expect(transformer.classList.contains('nad-3wt-node-highlight')).toBe(true);
        expect(callback).toHaveBeenCalledWith(true, position, 't3wt', 'THREE_WINDINGS_TRANSFORMER');

        getMousePosition.mockReturnValue(new Point(30, 40));
        svgDiv.dispatchEvent(new MouseEvent('mousemove'));
        expect(transformer.classList.contains('nad-3wt-node-highlight')).toBe(false);
        expect(callback.cancel).toHaveBeenCalled();
        expect(toggleHover).toHaveBeenCalledWith(false, null, '', '');
    });

    test('hovering an injection highlights its group and preserves its callback', () => {
        const svgDiv = document.createElement('div');
        svgDiv.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><g class="nad-injections"><g><g>
            <g id="injection"><polyline class="nad-edge-path"/><circle/></g>
        </g></g></g></svg>`;
        const callback = Object.assign(vi.fn(), { cancel: vi.fn() });
        const position = new Point(10, 20);
        const getMousePosition = vi.fn().mockReturnValue(position);
        const nad: NetworkAreaDiagramViewer = Object.assign(Object.create(NetworkAreaDiagramViewer.prototype), {
            svgDiv,
            diagramMetadata: { injections: [{ svgId: 'injection', equipmentId: 'load', componentType: 'LOAD' }] },
            hoverPositionPrecision: 0,
            getMousePosition,
            debounceToggleHoverCallback: callback,
            hideEdgePreviewPoints: vi.fn(),
        });
        const injection = svgDiv.querySelector<SVGElement>('#injection')!;
        const circle = svgDiv.querySelector<SVGElement>('circle')!;
        svgDiv.addEventListener('mouseover', (event) => nad['onHover'](event));
        svgDiv.addEventListener('mousemove', (event) => nad['handleHoverCallBack'](event));
        circle.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        circle.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));

        expect(injection.classList.contains('nad-injection-highlight')).toBe(true);
        expect(callback).toHaveBeenCalledWith(true, position, 'load', 'LOAD');

        getMousePosition.mockReturnValue(new Point(30, 40));
        svgDiv.dispatchEvent(new MouseEvent('mousemove'));
        expect(injection.classList.contains('nad-injection-highlight')).toBe(false);
    });

    test.each([
        ['voltage level', '#bus', 'VOLTAGE_LEVEL'],
        ['text node', '#label-content', 'TEXT_NODE'],
    ])('hovering a %s highlights its related bus and label', (_description, targetSelector, expectedType) => {
        const svgDiv = document.createElement('div');
        svgDiv.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">
            <g class="nad-vl-nodes"><g id="vl"><circle id="bus"/></g></g>
            <g class="nad-text-nodes"><foreignObject id="label"><div id="label-content"></div></foreignObject></g>
        </svg>`;
        const callback = Object.assign(vi.fn(), { cancel: vi.fn() });
        const position = new Point(10, 20);
        const getMousePosition = vi.fn().mockReturnValue(position);
        const nad: NetworkAreaDiagramViewer = Object.assign(Object.create(NetworkAreaDiagramViewer.prototype), {
            svgDiv,
            diagramMetadata: {
                nodes: [{ svgId: 'vl', equipmentId: 'voltage-level' }],
                busNodes: [{ svgId: 'bus', vlNode: 'vl' }],
                textNodes: [{ svgId: 'label', equipmentId: 'voltage-level', vlNode: 'vl' }],
            },
            hoverPositionPrecision: 0,
            getMousePosition,
            debounceToggleHoverCallback: callback,
            hideEdgePreviewPoints: vi.fn(),
        });
        const target = svgDiv.querySelector<SVGElement>(targetSelector)!;
        const bus = svgDiv.querySelector<SVGElement>('#bus')!;
        const label = svgDiv.querySelector('#label-content')!;
        svgDiv.addEventListener('mouseover', (event) => nad['onHover'](event));
        svgDiv.addEventListener('mousemove', (event) => nad['handleHoverCallBack'](event));
        target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        target.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));

        expect(bus.classList.contains('nad-busnode-highlight')).toBe(true);
        expect(label.classList.contains('nad-textnode-highlight')).toBe(true);
        expect(callback).toHaveBeenCalledWith(true, position, 'voltage-level', expectedType);

        getMousePosition.mockReturnValue(new Point(30, 40));
        svgDiv.dispatchEvent(new MouseEvent('mousemove'));
        expect(bus.classList.contains('nad-busnode-highlight')).toBe(false);
        expect(label.classList.contains('nad-textnode-highlight')).toBe(false);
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

    test.each([
        ['nad-branch-edges', 'LineEdge', 'LINE'],
        ['nad-3wt-edges', 'ThreeWtEdge', 'THREE_WINDINGS_TRANSFORMER'],
    ])(
        'hovering an edge in %s highlights it without changing callbacks or bending previews',
        (sectionClass, type, expectedType) => {
            const svgDiv = document.createElement('div');
            svgDiv.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><g class="${sectionClass}">
                <g id="edge"><polyline class="nad-edge-path"/></g>
            </g></svg>`;
            const edge: EdgeMetadata = {
                svgId: 'edge',
                equipmentId: 'equipment',
                node1: 'node1',
                node2: 'node2',
                busNode1: 'bus1',
                busNode2: 'bus2',
                type,
            };
            const callback = Object.assign(vi.fn(), { cancel: vi.fn() });
            const showPreview = vi.fn();
            const hidePreview = vi.fn();
            const position = new Point(10, 20);
            const getMousePosition = vi.fn().mockReturnValue(position);
            const nad: NetworkAreaDiagramViewer = Object.assign(Object.create(NetworkAreaDiagramViewer.prototype), {
                svgDiv,
                diagramMetadata: { edges: [edge] },
                hoverPositionPrecision: 0,
                getMousePosition,
                debounceToggleHoverCallback: callback,
                bendLines: true,
                bendableLines: type === 'LineEdge' ? ['edge'] : [],
                showEdgePreviewPoints: showPreview,
                hideEdgePreviewPoints: hidePreview,
            });
            const edgeElement = svgDiv.querySelector<SVGElement>('#edge')!;
            const path = svgDiv.querySelector<SVGElement>('.nad-edge-path')!;
            svgDiv.addEventListener('mouseover', (event) => nad['onHover'](event));
            svgDiv.addEventListener('mousemove', (event) => nad['handleHoverCallBack'](event));
            path.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            path.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));

            expect(edgeElement.classList.contains('nad-edge-highlight')).toBe(true);
            expect(callback).toHaveBeenCalledWith(true, position, 'equipment', expectedType);
            if (type === 'LineEdge') {
                expect(showPreview).toHaveBeenCalledWith(edge);
            } else {
                expect(showPreview).not.toHaveBeenCalled();
            }

            getMousePosition.mockReturnValue(new Point(30, 40));
            svgDiv.dispatchEvent(new MouseEvent('mousemove'));
            expect(edgeElement.classList.contains('nad-edge-highlight')).toBe(false);
            expect(hidePreview).toHaveBeenCalled();
            expect(callback.cancel).toHaveBeenCalled();
        }
    );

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
