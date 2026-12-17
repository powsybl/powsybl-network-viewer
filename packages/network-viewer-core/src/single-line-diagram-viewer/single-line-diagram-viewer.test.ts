/**
 * Copyright (c) 2026, RTE (http://www.rte-france.com)
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */

import { describe, test, expect, vi, it } from 'vitest';
import { SingleLineDiagramViewer, SldNavigationMode } from './single-line-diagram-viewer';

describe('Test SingleLineDiagramViewer', () => {
    const container = document.createElement('div');

    describe('test hover callback', () => {
        const onToggleHover = vi.fn();
        let svgContent: string;
        let svgMetadata: any;

        beforeEach(() => {
            onToggleHover.mockClear();
        });

        test('test trigger hover callback on label', () => {
            // Given
            svgContent = `<g id="equipmentId1"><rect class="sld-switch"/><text class="sld-label" id="tieLineId">TieLine</text></g>`;
            svgMetadata = {
                nodes: [{ id: 'equipmentId1', equipmentId: 'tieLineId', componentType: 'BOUNDARY_LINE' }],
            };
            const viewer: SingleLineDiagramViewer = Object.assign(Object.create(SingleLineDiagramViewer.prototype), {
                container: Object.assign(container, { innerHTML: svgContent }),
                svgMetadata: svgMetadata,
                onToggleHoverCallback: onToggleHover,
            });
            // When
            viewer['addEquipmentsPopover']();

            // Then
            // mouseover
            container.querySelector('text.sld-label')?.dispatchEvent(new MouseEvent('mouseover'));
            expect(onToggleHover).toHaveBeenNthCalledWith(1, true, expect.anything(), 'tieLineId', 'BOUNDARY_LINE');

            // mouseout
            container.querySelector('text.sld-label')?.dispatchEvent(new MouseEvent('mouseout'));
            expect(onToggleHover).toHaveBeenCalledTimes(2);
            expect(onToggleHover).toHaveBeenLastCalledWith(false, null, '', '');
        });

        it.each([
            [0, 'BREAKER'],
            [1, 'DISCONNECTOR'],
            [2, 'LOAD_BREAK_SWITCH'],
        ])('test trigger hover callback on switches %s %s', (index, componentType) => {
            // Given
            svgContent = `<g id="equipmentId${index}"><rect class="sld-switch"/></g>`;
            svgMetadata = {
                nodes: [{ id: `equipmentId${index}`, equipmentId: 'breaker1', componentType: componentType }],
            };
            const viewer: SingleLineDiagramViewer = Object.assign(Object.create(SingleLineDiagramViewer.prototype), {
                container: Object.assign(container, { innerHTML: svgContent }),
                svgMetadata: svgMetadata,
                onToggleHoverCallback: onToggleHover,
            });
            // When
            viewer['addEquipmentsPopover']();

            // Then
            // mouseover
            container.querySelector('#equipmentId' + index)?.dispatchEvent(new MouseEvent('mouseover'));
            expect(onToggleHover).toHaveBeenNthCalledWith(1, true, expect.anything(), 'breaker1', componentType);

            // mouseout
            container.querySelector('#equipmentId' + index)?.dispatchEvent(new MouseEvent('mouseout'));
            expect(onToggleHover).toHaveBeenCalledTimes(2);
            expect(onToggleHover).toHaveBeenLastCalledWith(false, null, '', '');
        });
    });
    describe('test navigation to next voltage level', () => {
        const onNextVoltage = vi.fn();
        const onToggleHover = vi.fn();
        const svgContent =
            `<g id="vl1"><g id="feeder1" transform="translate(100,50)"><text class="sld-label">Line 1</text></g>` +
            `<g id="feeder2" transform="translate(200,50)"><text class="sld-label">Line 2</text></g></g>`;
        const svgMetadata = {
            nodes: [
                { id: 'feeder1', vid: 'vl1', nextVId: 'vl2', componentType: 'LINE', direction: 'TOP' },
                // points to the displayed voltage level: no navigation
                { id: 'feeder2', vid: 'vl1', nextVId: 'vl1', componentType: 'LINE', direction: 'TOP' },
            ],
            components: [],
        };

        const buildViewer = (navigationMode?: SldNavigationMode) => {
            const viewer: SingleLineDiagramViewer = Object.assign(Object.create(SingleLineDiagramViewer.prototype), {
                container: Object.assign(container, { innerHTML: svgContent }),
                svgMetadata: svgMetadata,
                onNextVoltageCallback: onNextVoltage,
                onToggleHoverCallback: onToggleHover,
                selectionBackColor: 'white',
                arrowSvg: '<path class="arrow"/>',
                arrowHoverSvg: '<path class="arrow-hover"/>',
                navigationMode: navigationMode ?? SldNavigationMode.ARROW,
                setArrowsStyle: () => {},
            });
            viewer['addNavigationHandlers']();
            return viewer;
        };
        const leftClick = (el: Element | null | undefined) => {
            el?.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
            el?.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
        };
        const label = (id: string) => container.querySelector(`#${id} text.sld-label`);
        const arrows = () => container.querySelectorAll('path.arrow');

        beforeEach(() => {
            onNextVoltage.mockClear();
            onToggleHover.mockClear();
        });

        it.each([
            [undefined, 1, false],
            [SldNavigationMode.ARROW, 1, false],
            [SldNavigationMode.LABEL, 0, true],
            [SldNavigationMode.ARROW_AND_LABEL, 1, true],
        ])('mode %s: %s arrow(s), label navigation %s', (mode, nbArrows, labelNavigation) => {
            buildViewer(mode);

            expect(arrows().length).toBe(nbArrows);

            leftClick(label('feeder1'));
            if (labelNavigation) {
                expect(onNextVoltage).toHaveBeenCalledTimes(1);
                expect(onNextVoltage).toHaveBeenCalledWith('vl2', expect.anything());
                // the tooltip is hidden before navigating
                expect(onToggleHover).toHaveBeenCalledWith(false, null, '', '');
            } else {
                expect(onNextVoltage).not.toHaveBeenCalled();
            }

            // feeder pointing to the current voltage level is never navigable
            onNextVoltage.mockClear();
            leftClick(label('feeder2'));
            expect(onNextVoltage).not.toHaveBeenCalled();
        });

        test('label: right click or drag does not navigate', () => {
            buildViewer(SldNavigationMode.LABEL);
            const el = label('feeder1');
            el?.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
            el?.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
            el?.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
            el?.dispatchEvent(new MouseEvent('mousemove'));
            el?.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
            expect(onNextVoltage).not.toHaveBeenCalled();
        });

        test('arrow click navigates', () => {
            buildViewer(SldNavigationMode.ARROW);
            leftClick(arrows()[0]?.parentElement);
            expect(onNextVoltage).toHaveBeenCalledWith('vl2', expect.anything());
        });

        test('no navigation at all without callback', () => {
            const viewer = buildViewer(SldNavigationMode.ARROW_AND_LABEL);
            container.innerHTML = svgContent;
            viewer.onNextVoltageCallback = null;
            viewer['addNavigationHandlers']();
            expect(arrows().length).toBe(0);
            leftClick(label('feeder1'));
            expect(onNextVoltage).not.toHaveBeenCalled();
        });
    });
});
