/**
 * Copyright (c) 2026, RTE (http://www.rte-france.com)
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */

import { DiagramMetadata } from './diagram-metadata.ts';
import {
    NadBranchStyle,
    NadBusNodeStyle,
    NadInjectionStyle,
    NadLineStyle,
    NadStyleProvider,
    NadThreeWtStyle,
} from './nad-style-registry.ts';

function findSvgElement(container: HTMLElement, svgId: string): SVGElement | null {
    return container.querySelector<SVGElement>(`#${CSS.escape(svgId)}`);
}

// Bus Node Style
export function updateBusNodesStyle(diagramMetadata: DiagramMetadata, container: HTMLElement, style: NadStyleProvider) {
    diagramMetadata?.busNodes.forEach((busNode) => {
        const busNodeStyle = style.getBusNodeStyle?.(busNode.equipmentId);
        setOptionalStyle(busNode, formatBusNodeStyle(busNodeStyle));
        const element = findSvgElement(container, busNode.svgId);
        if (element) {
            element.removeAttribute('style');
            applyBusNodeStyle(element, busNodeStyle as NadBusNodeStyle);
        }
    });
}

// Edge / Branch Style
export function updateEdgeStyle(diagramMetadata: DiagramMetadata, container: HTMLElement, style: NadStyleProvider) {
    diagramMetadata?.edges.forEach((edge) => {
        const branchStyle = style?.getBranchStyle?.(edge.equipmentId) as NadBranchStyle;
        const element = findSvgElement(container, edge.svgId) as SVGElement;
        const paths = element?.querySelectorAll(':scope > path');
        const polylines = element?.querySelectorAll(':scope > polyline');
        const circles = element?.querySelectorAll(':scope > g > circle');
        if (paths.length == 2) {
            paths.forEach((elem) => elem.removeAttribute('style'));
            applyStyleOnSides(paths, branchStyle);
        }
        if (polylines.length == 2) {
            polylines.forEach((elem) => elem.removeAttribute('style'));
            applyStyleOnSides(polylines, branchStyle);
        }
        if (circles.length == 2) {
            circles.forEach((elem) => elem.removeAttribute('style'));
            applyStyleOnSides(circles, branchStyle);
        }

        if (edge.type == 'ThreeWtEdge' || edge.type == 'ThreeWtPstEdge') {
            const threeEdgeStyle = style?.getThreeWtStyle?.(edge.equipmentId) as NadThreeWtStyle;
            const element = findSvgElement(container, edge.svgId);
            const polyline = element?.querySelector(':scope > polyline') as SVGElement;
            if (edge.side == 'ONE') {
                polyline.removeAttribute('style');
                applyLineStyle(polyline, threeEdgeStyle?.side1);
            }
            if (edge.side == `TWO`) {
                polyline.removeAttribute('style');
                applyLineStyle(polyline, threeEdgeStyle?.side2);
            }
            if (edge.side == 'THREE') {
                polyline.removeAttribute('style');
                applyLineStyle(polyline, threeEdgeStyle?.side3);
            }
            const sideStyle =
                edge.side === 'ONE'
                    ? threeEdgeStyle?.side1
                    : edge.side === 'TWO'
                      ? threeEdgeStyle?.side2
                      : threeEdgeStyle?.side3;
            const edgeStyle = formatLineStyle(sideStyle);
            if (edgeStyle) {
                edge.style1 = edgeStyle;
            } else {
                delete edge.style1;
            }
            // https://github.com/powsybl/powsybl-diagram/blob/main/network-area-diagram/src/main/java/com/powsybl/nad/svg/metadata/DiagramMetadata.java#L203-L204
            // Three-winding legs store their style in style1, style2 is null.
            delete edge.style2;
        } else {
            const branchStyle = style.getBranchStyle?.(edge.equipmentId);
            const style1 = formatLineStyle(branchStyle?.side1);
            const style2 = formatLineStyle(branchStyle?.side2);
            if (style1) {
                edge.style1 = style1;
            } else {
                delete edge.style1;
            }
            if (style2) {
                edge.style2 = style2;
            } else {
                delete edge.style2;
            }
        }
    });
}
// Injections Style
export function updateInjectionStyle(
    diagramMetadata: DiagramMetadata,
    container: HTMLElement,
    style: NadStyleProvider
) {
    if (diagramMetadata?.injections) {
        diagramMetadata.injections.forEach((injectionNode) => {
            const injectionNodeStyle = style?.getInjectionStyle?.(injectionNode?.equipmentId) as NadInjectionStyle;
            const element = findSvgElement(container, injectionNode.svgId) as SVGElement;
            element?.removeAttribute('style');
            const subElements = element?.querySelectorAll('*');
            subElements.forEach((subElement) => {
                subElement.removeAttribute('style');
                applyInjectionNodeStyle(subElement as SVGElement, injectionNodeStyle);
            });
        });
    }
}

// ThreeWT Node Style (just node, the branch done in EdgeStyle function)
export function updateThreeWTNodeStyle(
    diagramMetadata: DiagramMetadata,
    container: HTMLElement,
    style: NadStyleProvider
) {
    diagramMetadata?.nodes.forEach((node) => {
        const threeNodeStyle = style?.getThreeWtStyle?.(node.equipmentId) as NadThreeWtStyle;
        if (node.type == 'THREEWT') {
            const element = findSvgElement(container, node.svgId) as SVGElement;
            const circles = element.querySelectorAll(':scope > circle');
            if (circles.length == 3) {
                circles.forEach((elem) => elem.removeAttribute('style'));
                applyLineStyle(circles.item(0) as SVGElement, threeNodeStyle?.side1);
                applyLineStyle(circles.item(1) as SVGElement, threeNodeStyle?.side2);
                applyLineStyle(circles.item(2) as SVGElement, threeNodeStyle?.side3);
            }
        }
        // legend style linked to busNode (no information in metadata busNode section, look first in nodes section)
        const legendElement = container.querySelector<SVGElement>(`[id="${node.legendSvgId}"]`) as SVGElement;
        const legendSquareElement = legendElement?.querySelector(':scope .nad-legend-square') as SVGElement;
        const busNode = diagramMetadata?.busNodes.find((bus) => bus.equipmentId.startsWith(node.equipmentId));
        if (busNode) {
            const busNodeStyle = style?.getBusNodeStyle?.(busNode?.equipmentId) as NadBusNodeStyle;
            legendSquareElement?.removeAttribute('style');
            applyBusNodeStyle(legendSquareElement, busNodeStyle);
        }
    });
}

function applyBusNodeStyle(element: SVGElement, busNodeStyle: NadBusNodeStyle) {
    // https://github.com/powsybl/powsybl-diagram/blob/main/network-area-diagram/src/main/java/com/powsybl/nad/svg/CustomStyleProvider.java#L76
    if (busNodeStyle?.fill) {
        element?.style.setProperty('background', busNodeStyle?.fill);
        element?.style.setProperty('fill', busNodeStyle?.fill);
    }
    if (busNodeStyle?.edge) {
        element?.style.setProperty('stroke', busNodeStyle?.edge);
        const edgeWidth: string = busNodeStyle?.edgeWidth ? busNodeStyle?.edgeWidth : '1px';
        element?.style.setProperty('border: solid ', busNodeStyle?.edge + ' ' + edgeWidth);
    }
    if (busNodeStyle?.edgeWidth) element?.style.setProperty('stroke-width', busNodeStyle?.edgeWidth);
}

function applyStyleOnSides(elements: NodeListOf<Element>, nadBranchStyle: NadBranchStyle) {
    //side 1
    const side1Element = elements.item(0) as SVGElement;
    const side1Style = nadBranchStyle?.side1;
    if (side1Style) {
        if (side1Style?.stroke) side1Element?.style.setProperty('stroke', side1Style.stroke);
        if (side1Style?.strokeWidth) side1Element?.style.setProperty('stroke-width', side1Style.strokeWidth);
        if (side1Style?.strokeDasharray)
            side1Element?.style.setProperty('stroke-dasharray', side1Style.strokeDasharray);
    }
    //side 2
    const side2Element = elements.item(1) as SVGElement;
    const side2Style = nadBranchStyle?.side2;
    if (side2Style) {
        if (side2Style?.stroke) side2Element?.style.setProperty('stroke', side2Style.stroke);
        if (side2Style?.strokeWidth) side2Element?.style.setProperty('stroke-width', side2Style.strokeWidth);
        if (side2Style?.strokeDasharray)
            side2Element?.style.setProperty('stroke-dasharray', side2Style.strokeDasharray);
    }
}

function applyLineStyle(element: SVGElement, lineStyle: NadLineStyle | undefined) {
    if (lineStyle?.stroke) element?.style.setProperty('stroke', lineStyle.stroke);
    if (lineStyle?.strokeWidth) element?.style.setProperty('stroke-width', lineStyle.strokeWidth);
    if (lineStyle?.strokeDasharray) element?.style.setProperty('stroke-dasharray', lineStyle.strokeDasharray);
}

function applyInjectionNodeStyle(element: SVGElement, injectionStyle: NadInjectionStyle) {
    if (injectionStyle?.stroke) element?.style.setProperty('stroke', injectionStyle?.stroke);
    if (injectionStyle?.strokeWidth) element?.style.setProperty('stroke-width', injectionStyle?.strokeWidth);
    if (injectionStyle?.strokeDasharray)
        element?.style.setProperty('stroke-dasharray', injectionStyle?.strokeDasharray);
}

function formatBusNodeStyle(style: NadBusNodeStyle | undefined): string | undefined {
    if (!style) {
        return undefined;
    }
    const parts: string[] = [];
    if (style.fill) {
        parts.push(`background:${style.fill}; fill:${style.fill};`);
    }
    if (style.edge) {
        parts.push(`stroke:${style.edge};`);
        parts.push(`border: solid ${style.edge} ${style.edgeWidth ?? '1px'};`);
    }
    if (style.edgeWidth) {
        parts.push(`stroke-width:${style.edgeWidth};`);
    }
    return parts.length > 0 ? parts.join(' ') : undefined;
}

function formatLineStyle(style: NadLineStyle | undefined): string | undefined {
    if (!style) {
        return undefined;
    }
    const parts: string[] = [];
    if (style.stroke) {
        parts.push(`stroke:${style.stroke};`);
    }
    if (style.strokeWidth) {
        parts.push(`stroke-width:${style.strokeWidth};`);
    }
    if (style.strokeDasharray) {
        parts.push(`stroke-dasharray:${style.strokeDasharray};`);
    }
    return parts.length > 0 ? parts.join(' ') : undefined;
}

function setOptionalStyle<T extends { style?: string }>(item: T, style: string | undefined) {
    if (style) {
        item.style = style;
    } else {
        delete item.style;
    }
}
