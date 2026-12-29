/**
 * Copyright (c) 2022-2024, RTE (http://www.rte-france.com)
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Point, SVG, Svg, ViewBoxLike } from '@svgdotjs/svg.js';
import '@svgdotjs/svg.panzoom.js';
import * as DiagramUtils from './diagram-utils';
import { CssLocationEnum, SvgParameters } from './svg-parameters';
import { LayoutParameters } from './layout-parameters';
import {
    BusNodeMetadata,
    DiagramMetadata,
    EdgeInfoMetadata,
    EdgeMetadata,
    InjectionMetadata,
    NodeMetadata,
    TextNodeMetadata,
} from './diagram-metadata';
import debounce from 'lodash.debounce';
import {
    AdaptiveTextZoomOptions,
    NadViewerParameters,
    NadViewerParametersOptions,
    OnBendLineCallbackType,
    OnClickNodeCallbackType,
    OnMoveNodesCallbackType,
    OnMoveTextNodeCallbackType,
    OnPolygonSelectionModeCallbackType,
    OnRightClickCallbackType,
    OnSelectionChangeCallbackType,
    OnToggleNadHoverCallbackType,
    SelectedNode,
} from './nad-viewer-parameters';
import * as ViewerButtons from './viewer-buttons';
import * as SvgUtils from './svg-utils';
import * as MetadataUtils from './metadata-utils';
import * as HalfEdgeUtils from './half-edge-utils';
import { Dimensions, EdgeType, ElementType, HalfEdge, ViewBox } from './diagram-types';
import { LibraryComponent } from './library-component';
import DefaultLibraryComponents from '../resources/default-library/components.json';
import * as ComponentUtils from './component-utils';
import { PolygonSelection } from './polygon-selection';

// Type for cancelable debounced functions (replaces @mui/utils Cancelable)
interface Cancelable {
    cancel(): void;
    flush(): void;
}

interface DraggedNode {
    node: NodeMetadata;
    xOrig: number;
    yOrig: number;
}

export type BranchState = {
    branchId: string;
    value1: number | string;
    value2: number | string;
    connected1: boolean;
    connected2: boolean;
    connectedBus1: string;
    connectedBus2: string;
};
export type VoltageLevelState = {
    voltageLevelId: string;
    busValue: {
        busId: string;
        voltage: number;
        angle: number;
    }[];
};

export enum LineOperation {
    BEND,
    STRAIGHTEN,
}

export enum DraggedElementType {
    VOLTAGE_LEVEL_NODE,
    TEXT_NODE,
    BENT_SQUARE,
}

// update css rules when zoom changes by this amount. This allows to not
// update when only translating (when translating, round errors lead to
// epsilon changes in the float values), or not too often a bit when smooth
// scrolling (the update may be entirely missed when smooth scrolling if
// you don't go over the threshold but that's ok, the user doesn't see rule
// threshold values so he will continue to zoom in or out to trigger the
// rule update. Using a debounce that ensure the last update is done
// eventually may be even worse as it could introduce flicker after the
// delay after the last zoom change.  We need a value that gives good
// performance but doesn't change the user experience
const dynamicCssRulesUpdateThreshold = 0.01;

export class NetworkAreaDiagramViewer {
    static readonly DEFAULT_PNG_BACKGROUND_COLOR = 'white';

    container: HTMLElement;
    svgDiv: HTMLElement;
    svgContent: string;
    diagramMetadata: DiagramMetadata | null;
    width: number;
    height: number;
    originalWidth: number;
    originalHeight: number;
    svgDraw: Svg | undefined;
    innerSvg: SVGElement | undefined;
    textNodesSection: SVGElement | undefined;
    textEdgesSection: SVGElement | undefined;
    edgeInfosSection: SVGElement | undefined;
    ratio = 1;
    selectedElement: SVGGraphicsElement | null = null;
    draggedElement: SVGGraphicsElement | null = null;
    hoveredElement: SVGElement | null = null;
    hoveredElementPosition: Point = new Point(0, 0);
    transform: SVGTransform | undefined;
    ctm: DOMMatrix | null | undefined = null;
    initialPosition: Point | null = null;
    svgParameters: SvgParameters;
    layoutParameters: LayoutParameters;
    nadViewerParameters: NadViewerParameters;
    edgeAngles1: Map<string, number> = new Map<string, number>();
    edgeAngles2: Map<string, number> = new Map<string, number>();
    draggedElementType: DraggedElementType | null = null;
    enableDragInteraction: boolean = false;
    enableMultiSelection: boolean = false;
    isDragging: boolean = false;
    cursorOverlayRect: SVGRectElement | null = null;
    endTextEdge: Point = new Point(0, 0);
    onMoveNodesCallback: OnMoveNodesCallbackType | null;
    onMoveTextNodeCallback: OnMoveTextNodeCallbackType | null;
    onClickNodeCallback: OnClickNodeCallbackType | null;
    onSelectionChangeCallback: OnSelectionChangeCallbackType | null;
    onPolygonSelectionModeCallback: OnPolygonSelectionModeCallbackType | null;
    selectedNodeIds: Set<string> = new Set<string>();
    polygonSelection: PolygonSelection | null = null;
    draggedNodes: Map<string, DraggedNode> = new Map<string, DraggedNode>();
    onToggleHoverCallback: OnToggleNadHoverCallbackType | null;
    debounceToggleHoverCallback: (OnToggleNadHoverCallbackType | null) & Cancelable;
    previousMaxDisplayedSize: number;
    edgesMap: Map<string, EdgeMetadata> = new Map<string, EdgeMetadata>();
    onRightClickCallback: OnRightClickCallbackType | null;
    originalNodePosition: Point = new Point(0, 0);
    originalTextNodeShift: Point = new Point(0, 0);
    originalTextNodeConnectionShift: Point = new Point(0, 0);
    lastZoomLevel: number = 0;
    zoomLevels: number[] = [0, 1000, 2200, 2500, 3000, 4000, 9000, 12000, 20000];
    isHoverCallbackUsed: boolean = false;
    hoverPositionPrecision: number = 0;
    bendLines: boolean = false;
    onBendLineCallback: OnBendLineCallbackType | null;
    straightenedElement: SVGGraphicsElement | null = null;
    bendableLines: string[] = [];

    linePointIndexMap = new Map<string, { edgeId: string; index: number }>();

    groupedEdgesIndexMap: Map<string, string[]> | null = null;

    nodeMap: Map<string, NodeMetadata> | null = null;

    componentLibrary: LibraryComponent[] = DefaultLibraryComponents;

    static readonly ZOOM_CLASS_PREFIX = 'nad-zoom-';
    static readonly SELECTED_CLASS = 'nad-selected';

    /**
     * @param container - The HTML element that will contain the SVG diagram.
     * @param svgContent - The SVG content to be rendered in the viewer.
     * @param diagramMetadata - Metadata associated with the diagram, including nodes, edges, and other properties.
     * @param nadViewerParametersOptions - Parameters for the network area diagram viewer.
     */
    constructor(
        container: HTMLElement,
        svgContent: string,
        diagramMetadata: DiagramMetadata | null,
        nadViewerParametersOptions: NadViewerParametersOptions | null
    ) {
        this.container = container;
        this.svgDiv = document.createElement('div');
        this.svgDiv.id = 'svg-container';
        this.svgContent = svgContent;
        this.diagramMetadata = diagramMetadata;
        this.nadViewerParameters = new NadViewerParameters(nadViewerParametersOptions ?? undefined);
        this.width = 0;
        this.height = 0;
        this.originalWidth = 0;
        this.originalHeight = 0;
        this.enableDragInteraction = this.nadViewerParameters.getEnableDragInteraction();
        this.enableMultiSelection = this.nadViewerParameters.getEnableMultiSelection();
        this.onMoveNodesCallback = this.nadViewerParameters.getOnMoveNodesCallback();
        this.onMoveTextNodeCallback = this.nadViewerParameters.getOnMoveTextNodeCallback();
        this.onRightClickCallback = this.nadViewerParameters.getOnRightClickCallback();
        this.onClickNodeCallback = this.nadViewerParameters.getOnClickNodeCallback();
        this.onSelectionChangeCallback = this.nadViewerParameters.getOnSelectionChangeCallback();
        this.onPolygonSelectionModeCallback = this.nadViewerParameters.getOnPolygonSelectionModeCallback();
        this.onToggleHoverCallback = this.nadViewerParameters.getOnToggleHoverCallback();
        this.debounceToggleHoverCallback = this.initDebounceToggleHoverCallback();
        this.onBendLineCallback = this.nadViewerParameters.getOnBendingLineCallback();
        this.zoomLevels = this.nadViewerParameters.getZoomLevels();
        this.zoomLevels.sort((a, b) => b - a);
        this.hoverPositionPrecision = this.nadViewerParameters.getHoverPositionPrecision();
        this.svgParameters = new SvgParameters(this.diagramMetadata?.svgParameters);
        if (this.enableMultiSelection) {
            // focusable, to receive the keys of the multi-selection
            this.svgDiv.tabIndex = -1;
            this.svgDiv.style.outline = 'none';
            this.svgDiv.addEventListener('keydown', (event) => this.onMultiSelectionKeyDown(event));
        }
        this.init();
        this.layoutParameters = new LayoutParameters(this.diagramMetadata?.layoutParameters);
        this.previousMaxDisplayedSize = 0;
        this.componentLibrary = this.nadViewerParameters.getComponentLibrary() ?? DefaultLibraryComponents;
    }

    public setWidth(width: number): void {
        this.width = width;
    }

    public setOriginalWidth(originalWidth: number): void {
        this.originalWidth = originalWidth;
    }

    public setHeight(height: number): void {
        this.height = height;
    }

    public setOriginalHeight(originalHeight: number): void {
        this.originalHeight = originalHeight;
    }

    public setContainer(container: HTMLElement): void {
        this.container = container;
    }

    public setSvgContent(svgContent: string): void {
        this.svgContent = svgContent;
    }

    public getWidth(): number {
        return this.width;
    }

    public getOriginalWidth(): number {
        return this.originalWidth;
    }

    public getHeight(): number {
        return this.height;
    }

    public getOriginalHeight(): number {
        return this.originalHeight;
    }

    public getContainer(): HTMLElement {
        return this.container;
    }

    public getSvgContent(): string {
        return this.svgContent;
    }

    public getViewBox(): ViewBoxLike | undefined {
        return this.svgDraw?.viewbox();
    }

    public setViewBox(viewBox: ViewBoxLike): void {
        this.svgDraw?.viewbox(viewBox);
    }

    public setPreviousMaxDisplayedSize(previousMaxDisplayedSize: number): void {
        this.previousMaxDisplayedSize = previousMaxDisplayedSize;
    }

    public getPreviousMaxDisplayedSize(): number {
        return this.previousMaxDisplayedSize;
    }

    private getNodeIdFromEquipmentId(equipmentId: string) {
        const node: NodeMetadata | undefined = this.diagramMetadata?.nodes.find(
            (node) => node.equipmentId == equipmentId
        );
        return node?.svgId || null;
    }

    public moveNodeToCoordinates(equipmentId: string, x: number, y: number) {
        const node: NodeMetadata | undefined = this.diagramMetadata?.nodes.find(
            (node) => node.equipmentId == equipmentId
        );
        if (node) {
            const previousPosition = new Point(node.x, node.y);
            this.moveNodeMetadata(node, new Point(x, y));
            this.redrawMovedNode(node, previousPosition);
            // reset initial position now that node is moved
            // to avoid wrong offset if the node is moved again before mouse up
            this.initialPosition = null;
        }
    }

    public moveTextNodeToCoordinates(
        equipmentId: string,
        shiftX: number,
        shiftY: number,
        connectionShiftX: number,
        connectionShiftY: number
    ) {
        const nodeId = this.getNodeIdFromEquipmentId(equipmentId);
        if (nodeId == null) {
            return;
        }
        const nodeElement: SVGGraphicsElement | null = this.svgDiv.querySelector('[id="' + nodeId + '"]');
        if (!nodeElement) {
            return;
        }
        const nodePosition: Point = SvgUtils.getPosition(nodeElement);

        const textNodeMetadata: TextNodeMetadata | undefined = this.diagramMetadata?.textNodes.find(
            (node) => node.equipmentId == equipmentId
        );
        if (!textNodeMetadata) {
            return;
        }

        const elemToMove: SVGGraphicsElement | null = this.svgDiv.querySelector(
            '[id="' + textNodeMetadata.svgId + '"]'
        );
        if (!elemToMove) {
            return;
        }
        this.endTextEdge = new Point(nodePosition.x + connectionShiftX, nodePosition.y + connectionShiftY);

        const textNodeTopLeftCornerPosition = new Point(nodePosition.x + shiftX, nodePosition.y + shiftY);

        // update metadata only
        this.updateTextNodeMetadata(textNodeMetadata.svgId, textNodeTopLeftCornerPosition);

        //update and redraw element
        this.updateElement(elemToMove);
        // reset initial position now that text node is moved
        // to avoid wrong offset if the text node is moved again before mouse up
        this.initialPosition = null;
    }

    // replaces the selection, keeping only the voltage level nodes
    public setSelectedNodeIds(nodeIds: string[]) {
        const selectedNodeIds = new Set(nodeIds.filter((nodeId) => this.isVoltageLevelNodeId(nodeId)));
        const addedNodeIds = [...selectedNodeIds].filter((nodeId) => !this.selectedNodeIds.has(nodeId));
        const removedNodeIds = [...this.selectedNodeIds].filter((nodeId) => !selectedNodeIds.has(nodeId));
        if (addedNodeIds.length === 0 && removedNodeIds.length === 0) {
            return;
        }
        this.selectedNodeIds = selectedNodeIds;
        addedNodeIds.forEach((nodeId) => this.setNodeSelectedClass(nodeId, true));
        removedNodeIds.forEach((nodeId) => this.setNodeSelectedClass(nodeId, false));
        this.onSelectionChangeCallback?.(this.getSelectedNodes());
    }

    // voltage level nodes have no type, unlike three windings transformer and boundary nodes
    private isVoltageLevelNodeId(nodeId: string): boolean {
        const node = this.getNodeMap().get(nodeId);
        return node !== undefined && !node.type && !node.invisible;
    }

    private getSelectedNodes(): SelectedNode[] {
        return [...this.selectedNodeIds].flatMap((nodeId) => {
            const node = this.getNodeMap().get(nodeId);
            return node ? [{ equipmentId: node.equipmentId, nodeId }] : [];
        });
    }

    private toggleNodesSelection(nodeIds: string[]) {
        const selectedNodeIds = new Set(this.selectedNodeIds);
        nodeIds.forEach((nodeId) => {
            if (!selectedNodeIds.delete(nodeId)) {
                selectedNodeIds.add(nodeId);
            }
        });
        this.setSelectedNodeIds([...selectedNodeIds]);
    }

    private setNodeSelectedClass(nodeId: string, isSelected: boolean) {
        [nodeId, this.getNodeMap().get(nodeId)?.legendSvgId].forEach((svgId) =>
            this.svgDiv
                .querySelector("[id='" + svgId + "']")
                ?.classList.toggle(NetworkAreaDiagramViewer.SELECTED_CLASS, isSelected)
        );
    }

    private onMultiSelectionKeyDown(event: KeyboardEvent) {
        if (event.key === 'Enter') {
            this.polygonSelection?.close(event.ctrlKey);
        } else if (event.key === 'Escape') {
            if (this.polygonSelection) {
                this.stopPolygonSelection();
            } else {
                this.setSelectedNodeIds([]);
            }
        }
    }

    public startPolygonSelection(startEvent?: MouseEvent) {
        if (this.polygonSelection || !this.svgDraw) {
            return;
        }
        this.polygonSelection = new PolygonSelection(
            this.svgDraw,
            (ctrlKey) => this.onPolygonSelectionClose(ctrlKey),
            () => this.stopPolygonSelection(),
            startEvent
        );
        this.svgDiv.focus({ preventScroll: true });
        this.onPolygonSelectionModeCallback?.(true);
    }

    public stopPolygonSelection() {
        if (!this.polygonSelection) {
            return;
        }
        this.polygonSelection.stop();
        this.polygonSelection = null;
        this.svgDiv.focus({ preventScroll: true });
        this.onPolygonSelectionModeCallback?.(false);
    }

    private onPolygonSelectionClose(invertSelection: boolean) {
        // from the metadata, to also select the nodes that are not drawn
        const nodeIds = (this.diagramMetadata?.nodes ?? [])
            .filter((node) => this.polygonSelection?.contains(new Point(node.x, node.y)))
            .map((node) => node.svgId);
        this.stopPolygonSelection();
        if (invertSelection) {
            this.toggleNodesSelection(nodeIds);
        } else {
            this.setSelectedNodeIds([...this.selectedNodeIds, ...nodeIds]);
        }
    }

    private hasNodeInteraction(): boolean {
        return (
            this.enableDragInteraction ||
            this.enableMultiSelection ||
            this.onRightClickCallback != null ||
            this.onClickNodeCallback != null
        );
    }

    public init() {
        if (!this.container || !this.svgContent) return;

        const dimensions: Dimensions | null = this.getDimensionsFromSvg();
        if (!dimensions) return;

        // clear the previous svg in div element before replacing
        this.container.innerHTML = '';

        // add nad viewer div
        const nadViewerDiv = document.createElement('div');
        nadViewerDiv.id = 'nad-viewer';
        nadViewerDiv.style.position = 'relative';
        this.container.appendChild(nadViewerDiv);

        // add buttons bar div
        if (this.nadViewerParameters.getAddButtons()) {
            nadViewerDiv.appendChild(this.getZoomButtonsBar());
            nadViewerDiv.appendChild(this.getActionButtonsBar());
        }

        // add svg div
        nadViewerDiv.appendChild(this.svgDiv);

        // set dimensions
        this.setOriginalWidth(dimensions.width);
        this.setOriginalHeight(dimensions.height);
        this.setWidth(
            dimensions.width < this.nadViewerParameters.getMinWidth()
                ? this.nadViewerParameters.getMinWidth()
                : Math.min(dimensions.width, this.nadViewerParameters.getMaxWidth())
        );
        this.setHeight(
            dimensions.height < this.nadViewerParameters.getMinHeight()
                ? this.nadViewerParameters.getMinHeight()
                : Math.min(dimensions.height, this.nadViewerParameters.getMaxHeight())
        );

        // set the SVG
        const viewBox: ViewBoxLike = this.nadViewerParameters.getInitialViewBox() ?? {
            x: dimensions.viewbox.x,
            y: dimensions.viewbox.y,
            width: dimensions.viewbox.width,
            height: dimensions.viewbox.height,
        };
        this.svgDraw = SVG().addTo(this.svgDiv).size(this.width, this.height).viewbox(viewBox);
        this.innerSvg = <SVGElement>this.svgDraw.svg(this.svgContent).node.firstElementChild;
        this.innerSvg.style.overflow = 'visible';

        // Ignore nad-edge-infos from the SVG in the AdaptiveTextZoom mode at init
        // It will be fullfilled later in the updateAdaptiveEdgeInfos
        if (this.nadViewerParameters.getAdaptiveTextZoom().enabled) {
            // if the nad-edge-infos section exists in the SVG, replace it by an empty one
            const existingEdgeInfos = <SVGElement>this.innerSvg?.querySelector(':scope > g.nad-edge-infos');
            if (existingEdgeInfos) {
                existingEdgeInfos.remove();
                console.warn(
                    'AdaptiveTextZoom mode activated: creating nad-edge-infos from metadata and ignoring it from the SVG'
                );
            }
            this.edgeInfosSection = this.createEmptyEdgeInfosSection();
        } else {
            this.edgeInfosSection = this.getOrCreateEdgeInfosSection();
        }
        this.textNodesSection = this.getOrCreateTextNodesSection();
        this.textEdgesSection = this.getOrCreateTextEdgesSection();
        // enforce the SVG elements order: edge infos, then text edges, then text nodes,
        // like in the original svg generation (see. powsybl-diagram's SvgWriter).
        // (append moves the sections, already attached, to the end of the SVG in that order)
        this.innerSvg.append(this.edgeInfosSection, this.textEdgesSection, this.textNodesSection);

        // add events
        const hasMetadata = this.diagramMetadata !== null;
        if (this.hasNodeInteraction() && hasMetadata) {
            this.svgDraw.on('mousedown', (e: Event) => {
                if ((e as MouseEvent).button == 0) {
                    this.onMouseLeftDown(e as MouseEvent);
                }
            });
            this.svgDraw.on('mousemove', (e: Event) => {
                this.onMouseMove(e as MouseEvent);
            });
            this.svgDraw.on('mouseup mouseleave', (e: Event) => {
                if ((e as MouseEvent).button == 0) {
                    this.onMouseLeftUpOrLeave(e as MouseEvent);
                }
            });
        }
        if (hasMetadata) {
            this.svgDraw.on('mouseover', (e: Event) => {
                this.onHover(e as MouseEvent);
            });

            this.svgDraw.on('mouseout', () => {
                this.clearHighlights();
                this.hideEdgePreviewPoints();
            });
        }
        if (this.onRightClickCallback != null && hasMetadata) {
            this.svgDraw.on('mousedown', (e: Event) => {
                if ((e as MouseEvent).button == 2) {
                    this.onMouseRightDown(e as MouseEvent);
                }
            });
        }

        this.svgDraw.on('panStart', () => {
            this.attachCursorOverlay('move');
        });
        this.svgDraw.on('panEnd', () => {
            this.detachCursorOverlay();
            //if the adaptive zoom feature is enabled, updates the diagram
            if (this.nadViewerParameters.getAdaptiveTextZoom().enabled) {
                this.adaptiveZoomViewboxUpdate(this.getCurrentlyMaxDisplayedSize());
            }
        });

        // add pan and zoom to the SVG
        // we check if there is an "initial zoom" by checking ratio of width and height of the nad compared with viewBox sizes
        const widthRatio = dimensions.viewbox.width / this.getWidth();
        const heightRatio = dimensions.viewbox.height / this.getHeight();
        this.ratio = Math.max(widthRatio, heightRatio);
        this.enablePanzoom();
        // PowSyBl NAD introduced server side calculated SVG viewbox. This viewBox attribute can be removed as it is copied in the panzoom svg tag.
        const firstChild: HTMLElement = <HTMLElement>this.svgDraw.node.firstChild;
        firstChild.removeAttribute('viewBox');
        firstChild.removeAttribute('width');
        firstChild.removeAttribute('height');

        if (
            this.nadViewerParameters.getEnableLevelOfDetail() ||
            this.nadViewerParameters.getAdaptiveTextZoom().enabled
        ) {
            this.svgDraw.fire('zoom'); // Forces a new dynamic zoom check to correctly update the dynamic CSS

            // We add an observer to track when the SVG's viewBox is updated by panzoom
            // (we have to do this instead of using panzoom's 'zoom' event to have accurate viewBox updates)
            this.checkAndUpdateLevelOfDetail();
            // Callback function to execute when mutations are observed
            const observerCallback = (mutationList: MutationRecord[]) => {
                for (const mutation of mutationList) {
                    if (mutation.attributeName === 'viewBox') {
                        this.checkAndUpdateLevelOfDetail();
                    }
                }
            };

            // Create a debounced version of the observer callback to limit the frequency of calls when the 'viewBox' attribute changes,
            // particularly during zooming operations, improving performance and avoiding redundant updates.
            const debouncedObserverCallback = debounce(observerCallback, 50);
            const observer = new MutationObserver(debouncedObserverCallback);
            observer.observe(this.svgDraw.node, { attributeFilter: ['viewBox'] });
        }

        if (this.hasNodeInteraction() && hasMetadata) {
            // fill empty elements: unknown buses and three windings transformers
            const emptyElements: NodeListOf<SVGGraphicsElement> = this.svgDiv.querySelectorAll(
                '.nad-unknown-busnode, .nad-3wt-nodes .nad-winding, g.nad-injections>g>g>g>g>circle'
            );
            emptyElements.forEach((emptyElement) => {
                emptyElement.style.fill = '#0000';
            });
        }
        if (this.onRightClickCallback != null && hasMetadata) {
            // fill empty branch elements: two windings transformers
            const emptyElements: NodeListOf<SVGGraphicsElement> = this.svgDiv.querySelectorAll(
                '.nad-branch-edges .nad-winding'
            );
            emptyElements.forEach((emptyElement) => {
                emptyElement.style.fill = '#0000';
            });
        }
    }

    private getOrCreateTextNodesSection(): SVGElement {
        let textNodesGElement = <SVGElement>this.innerSvg?.querySelector(':scope > g.nad-text-nodes');
        if (!textNodesGElement) {
            textNodesGElement = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            textNodesGElement.classList.add('nad-text-nodes');
            this.innerSvg?.appendChild(textNodesGElement);
        }
        return textNodesGElement;
    }

    private getOrCreateTextEdgesSection(): SVGElement {
        let legendEdgesSection = <SVGElement>this.innerSvg?.querySelector(':scope > g.nad-text-edges');
        if (!legendEdgesSection) {
            legendEdgesSection = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            legendEdgesSection.classList.add('nad-text-edges');
            this.innerSvg?.appendChild(legendEdgesSection);
        }
        return legendEdgesSection;
    }

    private createEmptyEdgeInfosSection(): SVGElement {
        const edgeInfos = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        edgeInfos.classList.add('nad-edge-infos');
        this.innerSvg?.appendChild(edgeInfos);
        return edgeInfos;
    }

    private getOrCreateEdgeInfosSection(): SVGElement {
        const edgeInfos = <SVGElement>this.innerSvg?.querySelector(':scope > g.nad-edge-infos');
        if (!edgeInfos) {
            return this.createEmptyEdgeInfosSection();
        }
        return edgeInfos;
    }

    private initDebounceToggleHoverCallback() {
        return debounce((hovered: boolean, mousePosition: Point | null, equipmentId: string, equipmentType: string) => {
            this.onToggleHoverCallback?.(hovered, mousePosition, equipmentId, equipmentType);
        }, 250);
    }

    private getZoomButtonsBar(): HTMLDivElement {
        const buttonsDiv = document.createElement('div');
        buttonsDiv.id = 'zoom-buttons-bars';
        buttonsDiv.style.display = 'inline-grid';
        buttonsDiv.style.alignItems = 'center';
        buttonsDiv.style.position = 'absolute';
        buttonsDiv.style.left = '6px';
        buttonsDiv.style.bottom = '6px';

        const zoomInButton = ViewerButtons.getZoomInButton();
        buttonsDiv.appendChild(zoomInButton);
        zoomInButton.addEventListener('click', () => {
            this.zoomIn();
        });
        const zoomOutButton = ViewerButtons.getZoomOutButton();
        buttonsDiv.appendChild(zoomOutButton);
        zoomOutButton.addEventListener('click', () => {
            this.zoomOut();
        });
        const zoomToFitButton = ViewerButtons.getZoomToFitButton();
        buttonsDiv.appendChild(zoomToFitButton);
        zoomToFitButton.addEventListener('click', () => {
            this.zoomToFit();
        });

        return buttonsDiv;
    }

    private getActionButtonsBar(): HTMLDivElement {
        const buttonsDiv = document.createElement('div');
        buttonsDiv.id = 'action-buttons-bars';
        buttonsDiv.style.display = 'flex';
        buttonsDiv.style.alignItems = 'center';
        buttonsDiv.style.position = 'absolute';
        buttonsDiv.style.left = '6px';
        buttonsDiv.style.top = '6px';

        const saveSvgButton = ViewerButtons.getSaveSvgButton();
        buttonsDiv.appendChild(saveSvgButton);
        saveSvgButton.addEventListener('click', () => {
            this.saveSvg();
        });

        const savePngButton = ViewerButtons.getSavePngButton();
        buttonsDiv.appendChild(savePngButton);
        savePngButton.addEventListener('click', () => {
            this.savePng(NetworkAreaDiagramViewer.DEFAULT_PNG_BACKGROUND_COLOR);
        });

        const screenshotButton = ViewerButtons.getDisabledScreenshotButton();
        buttonsDiv.appendChild(screenshotButton);
        screenshotButton.addEventListener('click', () => {
            this.screenshot(NetworkAreaDiagramViewer.DEFAULT_PNG_BACKGROUND_COLOR);
        });
        navigator.permissions
            .query({ name: 'clipboard-write' as PermissionName })
            .then((result) => {
                if (result.state == 'granted' || result.state == 'prompt') {
                    ViewerButtons.enableButton(screenshotButton);
                } else {
                    console.warn('Write access to clipboard not granted');
                }
            })
            .catch((err) => {
                // Firefox does not support clipboard-write permission
                console.warn('clipboard-write permission not supported: ' + err);
                // add button based on clipboard availability
                if (navigator.clipboard) {
                    ViewerButtons.enableButton(screenshotButton);
                } else {
                    console.warn('Navigator clipboard not available');
                }
            });

        const bendLinesButton = ViewerButtons.getBendLinesButton();
        buttonsDiv.appendChild(bendLinesButton);
        bendLinesButton.addEventListener('click', () => {
            if (this.bendLines) {
                this.disableLineBending();
                bendLinesButton.classList.remove('button-active');
                bendLinesButton.title = 'Enable line bending';
            } else {
                this.enableLineBending();
                if (this.bendLines) {
                    bendLinesButton.classList.add('button-active');
                    bendLinesButton.title = 'Disable line bending';
                }
            }
        });
        return buttonsDiv;
    }

    public getSvg(): string | null {
        return this.svgDraw === undefined ? null : this.svgDraw.svg();
    }

    public getJsonMetadata(): string | null {
        return JSON.stringify(this.diagramMetadata);
    }

    public getDimensionsFromSvg(): Dimensions | null {
        // Dimensions are set in the main svg tag attributes. We want to parse those data without loading the whole svg in the DOM.
        const result = this.svgContent.match('<svg[^>]*>');
        if (result === null || result.length === 0) {
            return null;
        }
        const emptiedSvgContent = result[0] + '</svg>';
        const svg: SVGSVGElement = new DOMParser()
            .parseFromString(emptiedSvgContent, 'image/svg+xml')
            .getElementsByTagName('svg')[0];
        const width = Number(svg.getAttribute('width'));
        const height = Number(svg.getAttribute('height'));
        const viewbox: ViewBox = svg.viewBox.baseVal;
        return { width: width, height: height, viewbox: viewbox };
    }

    private enablePanzoom() {
        this.svgDraw?.panZoom({
            panning: true,
            zoomMin: 0.5 / this.ratio, // maximum zoom OUT ratio (0.5 = at best, the displayed area is twice the SVG's size)
            zoomMax: 20 * this.ratio, // maximum zoom IN ratio (20 = at best, the displayed area is only 1/20th of the SVG's size)
            zoomFactor: 0.2,
        });
    }

    private disablePanzoom() {
        this.svgDraw?.panZoom({
            panning: false,
        });
    }
    private onMouseLeftDown(event: MouseEvent) {
        let targetElement = event.target as SVGElement;
        if (this.hoveredElement && this.existsNearbyHoveredElement(this.getMousePosition(event))) {
            targetElement = this.hoveredElement;
        }
        const selectableElem = SvgUtils.getSelectableFrom(targetElement);
        const draggableElem = SvgUtils.getDraggableFrom(targetElement);

        if (this.enableMultiSelection) {
            this.svgDiv.focus({ preventScroll: true });
            if (event.ctrlKey) {
                this.onMultiSelectionMouseDown(event, selectableElem);
                return;
            }
        }

        if (event.shiftKey) {
            this.initSelection(selectableElem);
            if (this.bendLines) {
                this.onStraightenStart(SvgUtils.getBendableFrom(targetElement));
            }
        } else {
            this.initSelection(selectableElem);

            if (this.enableDragInteraction) {
                this.initDrag(draggableElem);
            }

            if (this.bendLines && !draggableElem) {
                this.createEdgeBendPoint(SvgUtils.getBendableLineFrom(targetElement, this.bendableLines), event);
            }
        }
    }

    private onMultiSelectionMouseDown(event: MouseEvent, selectableElem?: SVGElement) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const nodeId = this.getNodeId(selectableElem);
        if (nodeId && this.isVoltageLevelNodeId(nodeId)) {
            this.toggleNodesSelection([nodeId]);
        } else {
            this.startPolygonSelection(event);
        }
    }

    private initSelection(selectableElem?: SVGElement) {
        if (!selectableElem) {
            return;
        }
        if (this.onClickNodeCallback != null) {
            this.disablePanzoom(); // keep pan zoom functionality if mouse over a node
        }
        this.selectedElement = selectableElem as SVGGraphicsElement;
    }

    private initDrag(draggableElem?: SVGElement) {
        if (!draggableElem) {
            return;
        }

        this.disablePanzoom();
        this.resetHoverCallback();
        this.hoveredElement = null;
        this.draggedElement = draggableElem as SVGGraphicsElement;

        if (SvgUtils.isBendable(this.draggedElement)) {
            this.draggedElementType = DraggedElementType.BENT_SQUARE;
        } else if (SvgUtils.isTextNode(draggableElem)) {
            this.draggedElementType = DraggedElementType.TEXT_NODE;
        } else {
            this.draggedElementType = DraggedElementType.VOLTAGE_LEVEL_NODE;
            this.draggedNodes = this.getDraggedNodes(
                this.selectedNodeIds.has(draggableElem.id) ? this.selectedNodeIds : new Set([draggableElem.id])
            );
        }
    }

    private getDraggedNodes(nodeIds: Set<string>): Map<string, DraggedNode> {
        const draggedNodes = new Map<string, DraggedNode>();
        [...nodeIds, ...this.getAttachedNodeIds(nodeIds)].forEach((nodeId) => {
            const node = this.getNodeMap().get(nodeId);
            if (node) {
                draggedNodes.set(nodeId, { node, xOrig: node.x, yOrig: node.y });
            }
        });
        return draggedNodes;
    }

    // the boundary and three windings transformer nodes, at the second end of their edges, whose voltage levels all move
    private getAttachedNodeIds(movedNodeIds: Set<string>): string[] {
        const attachedNodeIds = new Set<string>();
        const fixedNodeIds = new Set<string>();
        this.diagramMetadata?.edges.forEach((edge) => {
            if (this.getNodeMap().get(edge.node2)?.type && this.isVoltageLevelNodeId(edge.node1)) {
                if (movedNodeIds.has(edge.node1)) {
                    attachedNodeIds.add(edge.node2);
                } else {
                    fixedNodeIds.add(edge.node2);
                }
            }
        });
        return [...attachedNodeIds].filter((nodeId) => !fixedNodeIds.has(nodeId));
    }

    // Appends a transparent overlay rect on top of svgDraw with the given cursor.
    // Setting cursor on svgDraw.node or any ancestor of NAD nodes triggers a full CSS style
    // recalculation across thousands of descendants (inherited property cascade) causing
    // a multi-second freeze on large diagrams. Using a leaf rect with no children avoids this.
    // The rect is created on demand so it is absent from the DOM (and from SVG exports) at rest.
    private attachCursorOverlay(cursor: string) {
        if (!this.svgDraw) {
            return;
        }
        // Detach any existing overlay before creating a new one
        this.detachCursorOverlay();

        // Size of the transparent cursor overlay rect. Oversized on purpose so it always covers the viewport at any pan/zoom
        const size = 2000000;
        const overlay = this.svgDraw
            .rect()
            .attr({ x: -size / 2, y: -size / 2, width: size, height: size, fill: 'none' });
        overlay.node.style.cursor = cursor;
        overlay.node.style.pointerEvents = 'all';
        this.cursorOverlayRect = overlay.node;
    }

    private detachCursorOverlay() {
        this.cursorOverlayRect?.remove();
        this.cursorOverlayRect = null;
    }

    private onDragStart() {
        this.isDragging = true;

        // change cursor style
        this.attachCursorOverlay('grabbing');

        this.ctm = this.svgDraw?.node.getScreenCTM(); // used to compute mouse movement
        this.edgeAngles1 = new Map<string, number>(); // used for node redrawing
        this.edgeAngles2 = new Map<string, number>(); // used for node redrawing

        if (this.draggedElementType == DraggedElementType.TEXT_NODE) {
            this.initialPosition = SvgUtils.getTextNodePosition(this.draggedElement); // used for the offset
            this.endTextEdge = new Point(0, 0);
            const textNode: TextNodeMetadata | undefined = this.diagramMetadata?.textNodes.find(
                (textNode) => textNode.svgId == this.draggedElement?.id
            );
            if (textNode) {
                this.originalTextNodeShift = new Point(textNode.shiftX, textNode.shiftY);
                this.originalTextNodeConnectionShift = new Point(textNode.connectionShiftX, textNode.connectionShiftY);
            }
        } else if (this.draggedElementType == DraggedElementType.VOLTAGE_LEVEL_NODE) {
            this.initialPosition = SvgUtils.getPosition(this.draggedElement); // used for the offset
            const node: NodeMetadata | undefined = this.diagramMetadata?.nodes.find(
                (node) => node.svgId == this.draggedElement?.id
            );
            if (node) {
                this.originalNodePosition = new Point(node.x, node.y);
            }
        } else if (this.draggedElementType === DraggedElementType.BENT_SQUARE) {
            this.initialPosition = SvgUtils.getPosition(this.draggedElement);
        }
    }

    private onMouseMove(event: MouseEvent) {
        if (!this.draggedElement) {
            this.handleHoverCallBack(event);
            return;
        }

        event.preventDefault();
        this.ctm = this.svgDraw?.node.getScreenCTM();
        const mousePosition = this.getMousePosition(event);

        if (!this.isDragging) {
            this.onDragStart();
        }

        if (this.draggedElementType === DraggedElementType.TEXT_NODE) {
            const topLeftCornerPosition = SvgUtils.getTextNodeTopLeftCornerFromCenter(
                this.draggedElement,
                mousePosition
            );
            this.updateTextNodeMetadata(this.draggedElement.id, topLeftCornerPosition);
            this.updateElement(this.draggedElement);
        } else if (this.draggedElementType === DraggedElementType.VOLTAGE_LEVEL_NODE) {
            this.moveDraggedNodes(mousePosition);
        } else if (this.draggedElementType === DraggedElementType.BENT_SQUARE) {
            this.updateEdgeMetadata(this.draggedElement, mousePosition, LineOperation.BEND);
            this.redrawBentLine(this.draggedElement, LineOperation.BEND);
        }
    }

    private moveDraggedNodes(mousePosition: Point) {
        const dx = mousePosition.x - this.originalNodePosition.x;
        const dy = mousePosition.y - this.originalNodePosition.y;
        // all the nodes are moved in the metadata before redrawing, as the edges between them depend on both ends
        const previousPositions = new Map<NodeMetadata, Point>();
        this.draggedNodes.forEach(({ node, xOrig, yOrig }) => {
            previousPositions.set(node, new Point(node.x, node.y));
            this.moveNodeMetadata(node, new Point(xOrig + dx, yOrig + dy));
        });
        previousPositions.forEach((previousPosition, node) => this.redrawMovedNode(node, previousPosition));
    }

    private redrawMovedNode(node: NodeMetadata, previousPosition: Point) {
        const vlNode: SVGGraphicsElement | null = this.svgDiv.querySelector("[id='" + node.svgId + "']");
        if (vlNode) {
            this.updateElement(vlNode);
        } else {
            // not drawn: its previous position cannot be read from the SVG
            this.initialPosition = previousPosition;
            this.updateVoltageLevelNode(node.svgId, null);
        }
    }

    private moveNodeMetadata(node: NodeMetadata, position: Point) {
        const nodeMove = MetadataUtils.getNodeMove(node, position);
        node.x = nodeMove.xNew;
        node.y = nodeMove.yNew;
    }

    private updateTextNodeMetadata(textNodeId: string, position: Point) {
        const textNode: TextNodeMetadata | undefined = this.diagramMetadata?.textNodes.find(
            (textNode) => textNode.svgId == textNodeId
        );
        if (!textNode) {
            return;
        }

        const node: NodeMetadata | undefined = this.diagramMetadata?.nodes.find(
            (node) => node.svgId == textNode.vlNode
        );
        if (!node) {
            return;
        }

        const textNodeMoves = MetadataUtils.getTextNodeMoves(textNode, node, position, this.endTextEdge);
        textNode.shiftX = textNodeMoves[0].xNew;
        textNode.shiftY = textNodeMoves[0].yNew;
        textNode.connectionShiftX = textNodeMoves[1].xNew;
        textNode.connectionShiftY = textNodeMoves[1].yNew;
    }

    private updateElement(element: SVGGraphicsElement) {
        if (SvgUtils.isTextNode(element)) {
            this.initialPosition = SvgUtils.getTextNodePosition(element);
            this.updateVoltageLevelText(element);
        } else {
            this.initialPosition = SvgUtils.getPosition(element);
            this.updateVoltageLevelNode(element.id, element);
        }
    }

    private existsNearbyHoveredElement(mousePosition: Point): boolean {
        if (!this.hoveredElement) {
            return false;
        }
        return DiagramUtils.getDistance(this.hoveredElementPosition, mousePosition) <= this.hoverPositionPrecision;
    }

    private onHover(mouseEvent: MouseEvent) {
        const hoverableElem = SvgUtils.getHoverableFrom(mouseEvent.target as SVGElement);
        if (!hoverableElem) {
            return;
        }
        this.hoveredElement = hoverableElem;
        this.hoveredElementPosition = this.getMousePosition(mouseEvent);
    }

    private handleHoverCallBack(mouseEvent: MouseEvent) {
        if (!this.hoveredElement) {
            return;
        }

        const mousePosition = this.getMousePosition(mouseEvent);

        // Check if we are over the hovered object
        const hoverableElem = SvgUtils.getHoverableFrom(mouseEvent.target as SVGElement);
        if (hoverableElem && hoverableElem === this.hoveredElement) {
            // We are still over the hoveredElement, we update the mouse position
            this.hoveredElementPosition = mousePosition;
        }

        if (this.existsNearbyHoveredElement(mousePosition)) {
            if (SvgUtils.isHighlightableElement(this.hoveredElement)) {
                this.handleHighlightableElementHover(this.hoveredElement, mousePosition);
            } else if (SvgUtils.isInjection(this.hoveredElement)) {
                this.handleInjectionHover(this.hoveredElement, mousePosition);
            } else {
                this.handleEdgeHover(this.hoveredElement, mousePosition);
            }
            this.isHoverCallbackUsed = true;
        } else {
            this.clearHighlights();
            this.resetHoverCallback();
            this.hoveredElement = null;
            this.hideEdgePreviewPoints();
        }
    }

    private resetHoverCallback(): void {
        this.debounceToggleHoverCallback.cancel();
        if (this.isHoverCallbackUsed) {
            this.isHoverCallbackUsed = false;
            this.onToggleHoverCallback?.(false, null, '', '');
        }
    }

    private onMouseLeftUpOrLeave(mouseEvent: MouseEvent) {
        // check if I moved or selected an element
        if (this.isDragging) {
            // moving element
            this.onDragEnd();
            this.enablePanzoom();
        } else if (this.selectedElement) {
            // selecting element
            const mousePosition = this.getMousePosition(mouseEvent);
            this.onSelectEnd(mousePosition);
            this.enablePanzoom();
        } else if (this.straightenedElement) {
            // straightening line
            this.onStraightenEnd();
            this.enablePanzoom();
        } else if (this.draggedElement) {
            // this.draggedElement could be defined here even if this.isDragging
            // is false in case of text selection. then we must re enable pan zoom.
            this.enablePanzoom();
        }
        // It's tempting to want to factor by calling 'enablePanzoom' here,
        // however it's a bad idea and breaks the functionality of the pan!
        this.resetMouseEventParams();
    }

    private resetMouseEventParams() {
        this.resetHoverCallback();
        this.hoveredElement = null;
        this.selectedElement = null;
        this.isDragging = false;
        this.draggedElement = null;
        this.draggedElementType = null;
        this.draggedNodes = new Map<string, DraggedNode>();
        this.initialPosition = null;
        this.ctm = null;
        this.originalNodePosition = new Point(0, 0);
        this.originalTextNodeShift = new Point(0, 0);
        this.originalTextNodeConnectionShift = new Point(0, 0);

        // change cursor style back to normal
        this.detachCursorOverlay();
    }

    private onDragEnd() {
        if (!this.draggedElement) {
            return;
        }
        switch (this.draggedElementType) {
            case DraggedElementType.BENT_SQUARE:
                this.callBendLineCallback(this.draggedElement, LineOperation.BEND);
                break;
            case DraggedElementType.TEXT_NODE:
                this.callMoveTextNodeCallback(this.draggedElement);
                break;
            case DraggedElementType.VOLTAGE_LEVEL_NODE:
                // the moved nodes may have entered or left the displayed area
                if (this.nadViewerParameters.getAdaptiveTextZoom().enabled) {
                    this.adaptiveZoomViewboxUpdate(this.getCurrentlyMaxDisplayedSize());
                }
                this.callMoveNodesCallback();
                break;
            default:
                return;
        }
    }

    private callMoveNodesCallback() {
        this.onMoveNodesCallback?.(
            [...this.draggedNodes.values()].map(({ node, xOrig, yOrig }) => ({
                equipmentId: node.equipmentId,
                nodeId: node.svgId,
                x: node.x,
                y: node.y,
                xOrig,
                yOrig,
            }))
        );
    }

    private callMoveTextNodeCallback(textNodeElement: SVGGraphicsElement) {
        if (this.onMoveTextNodeCallback) {
            const textNode: TextNodeMetadata | undefined = this.diagramMetadata?.textNodes.find(
                (textNode) => textNode.svgId == textNodeElement.id
            );
            if (!textNode) {
                return;
            }

            const node: NodeMetadata | undefined = this.diagramMetadata?.nodes.find(
                (node) => node.svgId == textNode.vlNode
            );
            if (!node) {
                return;
            }

            this.onMoveTextNodeCallback(
                node.equipmentId,
                node.svgId,
                textNode.svgId,
                textNode.shiftX,
                textNode.shiftY,
                this.originalTextNodeShift.x,
                this.originalTextNodeShift.y,
                textNode.connectionShiftX,
                textNode.connectionShiftY,
                this.originalTextNodeConnectionShift.x,
                this.originalTextNodeConnectionShift.y
            );
        }
    }

    private onSelectEnd(mousePosition: Point) {
        this.callClickNodeCallback(mousePosition);
    }

    // position w.r.t the SVG box
    private getMousePosition(event: MouseEvent): Point {
        return new Point(
            (event.clientX - (this.ctm?.e ?? 0)) / (this.ctm?.a ?? 1),
            (event.clientY - (this.ctm?.f ?? 0)) / (this.ctm?.d ?? 1)
        );
    }

    // translation w.r.t. the initial position
    private getTranslation(position: Point): Point {
        if (this.initialPosition) {
            return new Point(position.x - this.initialPosition.x, position.y - this.initialPosition.y);
        }
        return new Point(0, 0);
    }

    private updateVoltageLevelText(textNode: SVGGraphicsElement) {
        globalThis.getSelection()?.empty(); // to avoid text highlighting in firefox

        const textNodeMetadata = this.diagramMetadata?.textNodes.find((node) => node.svgId === textNode.id);
        if (!textNodeMetadata) {
            return;
        }

        const vlNodeMetadata = this.diagramMetadata?.nodes.find((node) => node.svgId === textNodeMetadata.vlNode);
        if (vlNodeMetadata) {
            const position = new Point(
                vlNodeMetadata.x + textNodeMetadata.shiftX,
                vlNodeMetadata.y + textNodeMetadata.shiftY
            );
            this.updateText(textNode, vlNodeMetadata, position);
        }
    }

    private updateVoltageLevelNode(nodeId: string, vlNode: SVGGraphicsElement | null) {
        const nodeMetadata = this.diagramMetadata?.nodes.find((node) => node.svgId === nodeId);
        if (nodeMetadata) {
            const position = new Point(nodeMetadata.x, nodeMetadata.y);
            if (vlNode) {
                this.updateNodePosition(vlNode, position);
            }
            const textNode: SVGGraphicsElement | null = this.svgDiv.querySelector(
                "[id='" + nodeMetadata.legendSvgId + "']"
            );
            if (textNode) {
                this.updateVoltageLevelText(textNode);
            }
            this.updateEdges(nodeId, vlNode, position);
            this.updateInjections(nodeId, position);
        }
    }

    private updateNodePosition(vlNode: SVGGraphicsElement, position: Point) {
        vlNode.setAttribute('transform', 'translate(' + DiagramUtils.getFormattedPoint(position) + ')');
    }

    private updateText(textNode: SVGGraphicsElement, nodeMetadata: NodeMetadata, position: Point) {
        // update text node position
        this.updateTextNodePosition(textNode, position);

        // redraw text edge
        // moved with its node, the legend keeps its connection: it does not need to be measured
        const textNodeSize = this.draggedNodes.size > 0 ? { width: 0, height: 0 } : SvgUtils.getTextNodeSize(textNode);
        this.redrawTextEdge(
            nodeMetadata.legendEdgeSvgId,
            position,
            nodeMetadata,
            textNodeSize.height,
            textNodeSize.width
        );
    }

    private updateTextNodePosition(textElement: SVGGraphicsElement | null, point: Point) {
        if (textElement != null) {
            textElement.setAttribute('x', DiagramUtils.getFormattedValue(point.x));
            textElement.setAttribute('y', DiagramUtils.getFormattedValue(point.y));
        }
    }

    private redrawTextEdge(
        textEdgeId: string | undefined,
        textNodePosition: Point,
        node: NodeMetadata,
        textHeight: number,
        textWidth: number
    ) {
        if (!textEdgeId) {
            return;
        }
        const textEdge: SVGGraphicsElement | null = this.svgDiv.querySelector("[id='" + textEdgeId + "']");
        if (textEdge != null) {
            // compute voltage level circle radius
            const busNodes: BusNodeMetadata[] | undefined = this.diagramMetadata?.busNodes.filter(
                (busNode) => busNode.vlNode == node.svgId
            );
            const nbNeighbours = busNodes !== undefined && busNodes.length > 1 ? busNodes.length - 1 : 0;
            const voltageLevelCircleRadius = DiagramUtils.getVoltageLevelCircleRadius(
                nbNeighbours,
                node?.fictitious,
                this.svgParameters
            );
            // compute text edge start and end
            const vlNodePosition = new Point(node.x, node.y);
            const textNodeMetadata = this.diagramMetadata?.textNodes.find((tn) => tn.svgId === node.legendSvgId);
            if (textHeight !== 0 || textWidth !== 0) {
                this.endTextEdge = DiagramUtils.getTextEdgeEnd(
                    textNodePosition,
                    vlNodePosition,
                    this.layoutParameters.getTextNodeEdgeConnectionYShift(),
                    textHeight,
                    textWidth
                );
                // save endTextEdge to metadata, to be used when both textHeight and textWidth are zero
                if (textNodeMetadata) {
                    textNodeMetadata.connectionShiftX = this.endTextEdge.x - node.x;
                    textNodeMetadata.connectionShiftY = this.endTextEdge.y - node.y;
                }
            } else if (textNodeMetadata) {
                // when the text node is moved programmatically or hidden by CSS (enableLevelOfDetail feature)
                // textNode?.firstElementChild?.scrollHeight and textNode?.firstElementChild?.scrollWidth seem not defined,
                // so textHeight and textWidth are zero; in these cases, compute endTextEdge using metadata
                this.endTextEdge = new Point(
                    node.x + (textNodeMetadata.connectionShiftX ?? 0),
                    node.y + (textNodeMetadata.connectionShiftY ?? 0)
                );
            }
            const startTextEdge = DiagramUtils.getPointAtDistance(
                vlNodePosition,
                this.endTextEdge,
                voltageLevelCircleRadius
            );
            // update text edge polyline
            const polyline = DiagramUtils.getFormattedPolyline([startTextEdge, this.endTextEdge]);
            textEdge.setAttribute('points', polyline);
        }
    }

    private updateSvgElementPosition(svgElementId: string | undefined, translation: Point) {
        if (!svgElementId) return;
        const svgElement: SVGGraphicsElement | null = this.svgDiv.querySelector("[id='" + svgElementId + "']");
        if (svgElement) {
            const transform = SvgUtils.getTransform(svgElement);
            const totalTranslation = new Point(
                (transform?.matrix.e ?? 0) + translation.x,
                (transform?.matrix.f ?? 0) + translation.y
            );
            svgElement?.setAttribute(
                'transform',
                'translate(' + DiagramUtils.getFormattedPoint(totalTranslation) + ')'
            );
        }
    }

    private updateInjections(vlNodeId: string, position: Point) {
        // get edges connected to the the node we are moving
        const injections: InjectionMetadata[] | undefined = this.diagramMetadata?.injections?.filter(
            (inj) => inj.vlNodeId == vlNodeId
        );
        injections?.forEach((inj) => {
            const translation = this.getTranslation(position);
            this.updateSvgElementPosition(inj.svgId, translation);
            this.updateSvgElementPosition(inj.edgeInfo?.svgId, translation);
        });
    }

    private updateEdges(vlNodeId: string, vlNode: SVGGraphicsElement | null, position: Point) {
        // get edges connected to the node we are moving
        const edges: EdgeMetadata[] = this.getEdgesMetadata(vlNodeId);
        // group edges, to have multibranches - branches connecting the same nodes - together
        const groupedEdges: Map<string, EdgeMetadata[]> = new Map<string, EdgeMetadata[]>();
        const loopEdges: Map<string, EdgeMetadata[]> = new Map<string, EdgeMetadata[]>();
        edges?.forEach((edge) => {
            let edgeGroup: EdgeMetadata[] = [];
            if (edge.node1 == edge.node2) {
                // loop edge
                if (loopEdges.has(edge.node1)) {
                    edgeGroup = loopEdges.get(edge.node1) ?? [];
                }
                edgeGroup.push(edge);
                loopEdges.set(edge.node1, edgeGroup);
            } else {
                const edgeGroupId = MetadataUtils.getGroupedEdgesIndexKey(edge);
                if (groupedEdges.has(edgeGroupId)) {
                    edgeGroup = groupedEdges.get(edgeGroupId) ?? [];
                }
                edgeGroup.push(edge);
                groupedEdges.set(edgeGroupId, edgeGroup);
            }
        });
        const movedNode = this.diagramMetadata?.nodes.find((n) => n.svgId == vlNodeId);
        if (!movedNode) return;
        // redraw grouped edges
        for (const edgeGroup of groupedEdges.values()) {
            this.redrawEdgeGroup(movedNode, edgeGroup);
            this.redrawOtherVoltageLevelNode(edgeGroup[0], vlNodeId);
        }
        // redraw loop edges
        for (const edgeGroup of loopEdges.values()) {
            this.redrawLoopEdgeGroup(edgeGroup, position);
        }

        // redraw node
        this.redrawVoltageLevelNode(vlNode, edges);
    }

    private getEdgesMetadata(vlNodeId: string): EdgeMetadata[] {
        const filterResult = this.diagramMetadata?.edges.filter(
            (edge) => edge.node1 == vlNodeId || edge.node2 == vlNodeId
        );
        return filterResult ?? [];
    }

    private addInjectionEdges(vlNodeId: string, injectionsEdges: Map<string, InjectionMetadata[]>) {
        const injections: InjectionMetadata[] | undefined = this.diagramMetadata?.injections?.filter(
            (injection) => injection.vlNodeId == vlNodeId
        );
        injections?.forEach((inj) => {
            this.addInjectionEdge(inj.busNodeId, inj, injectionsEdges);
        });
    }

    private addBusNodeEdge(busNodeId: string | null, edge: EdgeMetadata, busNodeEdges: Map<string, EdgeMetadata[]>) {
        let busEdgeGroup: EdgeMetadata[] = [];
        if (busNodeId != null) {
            if (busNodeEdges.has(busNodeId)) {
                busEdgeGroup = busNodeEdges.get(busNodeId) ?? [];
            }
            busEdgeGroup.push(edge);
            busNodeEdges.set(busNodeId, busEdgeGroup);
        }
    }

    private addInjectionEdge(
        busNodeId: string | null,
        injection: InjectionMetadata,
        injectionEdges: Map<string, InjectionMetadata[]>
    ) {
        let injectionEdgesGroup: InjectionMetadata[] = [];
        if (busNodeId != null) {
            if (injectionEdges.has(busNodeId)) {
                injectionEdgesGroup = injectionEdges.get(busNodeId) ?? [];
            }
            injectionEdgesGroup.push(injection);
            injectionEdges.set(busNodeId, injectionEdgesGroup);
        }
    }

    private redrawEdgeGroup(node: NodeMetadata, edges: EdgeMetadata[]) {
        const edgeNodePoints = MetadataUtils.getEdgeNodePoints(edges[0], this.diagramMetadata);
        for (let iEdge = 0; iEdge < edges.length; iEdge++) {
            this.redrawEdge(node, edges[iEdge], iEdge, edges.length, edgeNodePoints[0], edgeNodePoints[1]);
        }
    }

    private redrawEdge(
        node: NodeMetadata,
        edge: EdgeMetadata,
        iEdge: number,
        groupedEdgesCount: number,
        point1?: Point,
        point2?: Point
    ) {
        // get edge type
        const edgeType = MetadataUtils.getEdgeType(edge);
        if (edgeType == EdgeType.UNKNOWN) {
            return;
        }

        if (this.isThreeWtEdge(edgeType)) {
            this.redrawThreeWtEdge(node, edge);
        } else {
            const halfEdges = this.getHalfEdges(edge, iEdge, groupedEdgesCount, point1, point2);
            this.redrawBranchEdge(edge, halfEdges[0], halfEdges[1]);
        }
    }

    private isThreeWtEdge(edgeType: EdgeType) {
        return (
            edgeType == EdgeType.THREE_WINDINGS_TRANSFORMER ||
            edgeType == EdgeType.THREE_WINDINGS_PHASE_SHIFT_TRANSFORMER
        );
    }

    private redrawBranchEdge(edge: EdgeMetadata, halfEdge1: HalfEdge | null, halfEdge2: HalfEdge | null) {
        const edgeNode: SVGGraphicsElement | null = this.svgDiv.querySelector("[id='" + edge.svgId + "']");
        if (!edgeNode) return;

        this.redrawHalfEdge(edgeNode, halfEdge1);
        this.redrawHalfEdge(edgeNode, halfEdge2);

        const edgeType = MetadataUtils.getEdgeType(edge);
        const isTransformerEdge = DiagramUtils.isTransformerEdge(edgeType);
        const isHVDCLineEdge = edgeType == EdgeType.HVDC_LINE_LCC || edgeType == EdgeType.HVDC_LINE_VSC;
        if (isTransformerEdge) {
            this.redrawTransformer(edgeNode, halfEdge1, halfEdge2, edgeType);
        } else if (isHVDCLineEdge) {
            this.redrawConverterStation(edgeNode, halfEdge1, halfEdge2);
        }

        // if present, move edge labels
        if (edge.edgeInfoMiddle) {
            const edgeInfoElement = this.getEdgeInfo(edge.edgeInfoMiddle.svgId);
            if (!edgeInfoElement) return;

            const hasBothLabels = edge.edgeInfoMiddle.labelA !== undefined && edge.edgeInfoMiddle.labelB !== undefined;

            this.redrawMiddleEdgeArrowAndLabels(
                halfEdge1,
                halfEdge2,
                edgeInfoElement,
                edge.edgeInfoMiddle.direction ?? edge.edgeInfoMiddle.directionB,
                edge.edgeInfoMiddle.directionA,
                hasBothLabels
            );
        }
    }

    private redrawHalfEdge(edgeNode: SVGGraphicsElement, halfEdge: HalfEdge | null) {
        if (!halfEdge) return;

        // store edge angle, to use them for bus node redrawing
        const edgeAnglesCache = halfEdge.side == '1' ? this.edgeAngles1 : this.edgeAngles2;
        edgeAnglesCache.set(edgeNode.id, HalfEdgeUtils.getEdgeStartAngle(halfEdge));

        // move edge polyline
        const polyline = this.getHalfEdgeNodeFromEdgeNode(edgeNode, halfEdge.side);
        polyline?.setAttribute('points', DiagramUtils.getFormattedPolyline(halfEdge.edgePoints));

        // redraw edge arrow and labels
        this.redrawEdgeArrowAndLabels(halfEdge);
    }

    private getHalfEdgeNodeFromEdgeNode(edgeNode: SVGGraphicsElement, side: string): HTMLElement | null {
        const allPath = edgeNode.querySelectorAll(':scope > polyline.nad-edge-path');
        return this.getHalfEdgeNodeFromEdgeElements(allPath, side);
    }

    private getHalfEdgeNode(edgeId: string, side: string): HTMLElement | null {
        const allPath = this.svgDiv.querySelectorAll("[id='" + edgeId + "'] > .nad-edge-path");
        return this.getHalfEdgeNodeFromEdgeElements(allPath, side);
    }

    private getHalfEdgeNodeFromEdgeElements(allPath: NodeListOf<Element>, side: string) {
        if (!allPath) return null;
        if (allPath.length > 1) {
            return allPath.item(side == '1' ? 0 : 1) as HTMLElement;
        } else {
            // only one path: half-visible edge, assuming the asked side is the visible one!
            return allPath.item(0) as HTMLElement;
        }
    }

    private redrawEdgeArrowAndLabels(halfEdge: HalfEdge, edgeInfo: SVGElement | null = null) {
        if (!halfEdge.edgeInfoId) {
            return;
        }
        if (!edgeInfo) {
            edgeInfo = this.getEdgeInfo(halfEdge.edgeInfoId);
            if (!edgeInfo) return;
        }

        // move edge info
        const infoPoint = HalfEdgeUtils.getInfoPoint(halfEdge, this.svgParameters);
        edgeInfo.setAttribute('transform', 'translate(' + DiagramUtils.getFormattedPoint(infoPoint) + ')');

        // move edge arrows
        const arrowsNum = this.redrawArrows(edgeInfo, HalfEdgeUtils.getArrowRotation(halfEdge));

        // move edge labels
        const labelData = HalfEdgeUtils.getLabelData(halfEdge, this.svgParameters.getArrowLabelShift());
        const factor: number = arrowsNum == 2 ? this.svgParameters.getDoubleArrowShiftFactorText() : 1;
        // move edge labelB
        const labelBElement = edgeInfo.querySelector('text:nth-of-type(1)') as SVGGraphicsElement;
        this.redrawLabel(labelBElement, labelData.angle, labelData.external.shift * factor, labelData.external.style);
        // move edge labelA
        const labelAElement = edgeInfo.querySelector('text:nth-of-type(2)') as SVGGraphicsElement;
        this.redrawLabel(labelAElement, labelData.angle, labelData.internal.shift * factor, labelData.internal.style);
    }

    private redrawArrows(edgeInfo: SVGElement, arrowAngle: number): number {
        const arrowElements: NodeListOf<SVGGraphicsElement> = edgeInfo.querySelectorAll(':scope > path');
        const arrowRotateString: string = 'rotate(' + DiagramUtils.getFormattedValue(arrowAngle) + ')';
        if (arrowElements.length == 1) {
            arrowElements.item(0).setAttribute('transform', arrowRotateString);
        } else if (arrowElements.length == 2) {
            const shift: number =
                this.svgParameters.getArrowLabelShift() / this.svgParameters.getDoubleArrowShiftFactorArrows();
            arrowElements
                .item(0)
                .setAttribute(
                    'transform',
                    arrowRotateString + ' translate(' + DiagramUtils.getFormattedPoint(new Point(0, -shift)) + ')'
                );
            arrowElements
                .item(1)
                .setAttribute(
                    'transform',
                    arrowRotateString + ' translate(' + DiagramUtils.getFormattedPoint(new Point(0, shift)) + ')'
                );
        }
        return arrowElements.length;
    }
    private redrawLabel(
        labelElement: SVGGraphicsElement | null,
        angle: number,
        shift: number,
        style: string | undefined
    ) {
        if (labelElement) {
            labelElement.setAttribute('transform', 'rotate(' + DiagramUtils.getFormattedValue(angle) + ')');
            labelElement.setAttribute('x', DiagramUtils.getFormattedValue(shift));
            if (style) {
                labelElement.setAttribute('style', style);
            } else if (labelElement.hasAttribute('style')) {
                labelElement.removeAttribute('style');
            }
        }
    }

    private redrawMiddleEdgeArrowAndLabels(
        halfEdge1: HalfEdge | null,
        halfEdge2: HalfEdge | null,
        edgeInfo: SVGElement,
        direction: string | undefined,
        directionA: string | undefined,
        bothLabels: boolean
    ) {
        if (!edgeInfo) {
            return;
        }
        const infoPointAndAngle = HalfEdgeUtils.getInfoPointAndAngle(halfEdge1, halfEdge2);
        if (!infoPointAndAngle) return;
        const infoPoint = infoPointAndAngle[0];
        const infoAngle = infoPointAndAngle[1];

        edgeInfo.setAttribute('transform', 'translate(' + DiagramUtils.getFormattedPoint(infoPoint) + ')');

        let factor: number = 1;
        if (direction) {
            const arrowAngle = HalfEdgeUtils.getMiddleArrowRotation(halfEdge1, halfEdge2);
            const arrowsNum = this.redrawArrows(edgeInfo, arrowAngle);
            factor = arrowsNum == 2 ? this.svgParameters.getDoubleArrowShiftFactorText() : 1;
        }

        let shift = 0;
        let style: string | undefined = 'text-anchor:middle';
        let i = 1;
        if (bothLabels) {
            const labelBElement = edgeInfo.querySelector('text:nth-of-type(' + i++ + ')') as SVGGraphicsElement;
            const middleLabelBData = HalfEdgeUtils.getMiddleLabelData(
                halfEdge1,
                halfEdge2,
                true,
                this.svgParameters.getArrowLabelShift()
            );
            this.redrawLabel(labelBElement, infoAngle, middleLabelBData[0] * factor, middleLabelBData[1]);

            const middleLabelAData = HalfEdgeUtils.getMiddleLabelData(
                halfEdge1,
                halfEdge2,
                false,
                this.svgParameters.getArrowLabelShift()
            );
            shift = middleLabelAData[0];
            style = middleLabelAData[1];
        }

        const labelAElement = edgeInfo.querySelector('text:nth-of-type(' + i + ')') as SVGGraphicsElement;
        this.redrawLabel(labelAElement, infoAngle, shift * factor, style);
    }

    private redrawTransformer(
        edgeNode: SVGGraphicsElement,
        halfEdge1: HalfEdge | null,
        halfEdge2: HalfEdge | null,
        edgeType: EdgeType
    ) {
        if (!halfEdge1 && !halfEdge2) return;

        const transformerElement: SVGGraphicsElement = edgeNode.lastElementChild as SVGGraphicsElement;

        // move transformer circles
        const transformerCircles: NodeListOf<SVGGraphicsElement> = transformerElement?.querySelectorAll('circle');
        this.redrawTransformerCircle(transformerCircles.item(0), halfEdge1, halfEdge2);
        this.redrawTransformerCircle(transformerCircles.item(1), halfEdge2, halfEdge1);

        // if phase shifting transformer move transformer arrow
        const isPSTransformerEdge = edgeType == EdgeType.PHASE_SHIFT_TRANSFORMER;
        if (isPSTransformerEdge) {
            this.redrawTransformerArrow(transformerElement, halfEdge1, halfEdge2);
        }
    }

    private redrawTransformerCircle(
        transformerCircle: SVGGraphicsElement,
        halfEdge: HalfEdge | null,
        oppositeHalfEdge: HalfEdge | null
    ) {
        let circleCenter: Point = new Point(0, 0);
        if (halfEdge) {
            circleCenter = DiagramUtils.getPointAtDistance(
                halfEdge.edgePoints.at(-1)!,
                halfEdge.edgePoints.at(-2)!,
                -this.svgParameters.getTransformerCircleRadius()
            );
        } else if (oppositeHalfEdge) {
            circleCenter = DiagramUtils.getPointAtDistance(
                oppositeHalfEdge.edgePoints.at(-1)!,
                oppositeHalfEdge.edgePoints.at(-2)!,
                -2 * this.svgParameters.getTransformerCircleRadius()
            );
        }
        transformerCircle.setAttribute('cx', DiagramUtils.getFormattedValue(circleCenter.x));
        transformerCircle.setAttribute('cy', DiagramUtils.getFormattedValue(circleCenter.y));
    }

    private redrawTransformerArrow(
        transformerElement: SVGGraphicsElement,
        halfEdge1: HalfEdge | null,
        halfEdge2: HalfEdge | null
    ) {
        let rotationAngle = 0;
        let transformerCenter = new Point(0, 0);
        if (halfEdge1) {
            const start = halfEdge1.edgePoints.at(-2)!;
            const end = halfEdge1.edgePoints.at(-1)!;
            const shiftEnd = -1.5 * this.svgParameters.getTransformerCircleRadius();
            rotationAngle = DiagramUtils.getAngle(start, end);
            transformerCenter = DiagramUtils.getPointAtDistance(end, start, shiftEnd);
        } else if (halfEdge2) {
            const start = halfEdge2.edgePoints.at(-2)!;
            const end = halfEdge2.edgePoints.at(-1)!;
            const shiftEnd = -2 * this.svgParameters.getTransformerCircleRadius();
            rotationAngle = DiagramUtils.getAngle(end, start);
            transformerCenter = DiagramUtils.getPointAtDistance(end, start, shiftEnd);
        }

        const arrowPath: SVGGraphicsElement | null = transformerElement.querySelector('path');
        const matrix: string = DiagramUtils.getTransformerArrowMatrixString(
            rotationAngle,
            transformerCenter,
            this.svgParameters.getTransformerCircleRadius()
        );
        arrowPath?.setAttribute('transform', 'matrix(' + matrix + ')');
    }

    private redrawConverterStation(
        edgeNode: SVGGraphicsElement,
        halfEdge1: HalfEdge | null,
        halfEdge2: HalfEdge | null
    ) {
        const converterStationElement: SVGGraphicsElement = edgeNode.lastElementChild as SVGGraphicsElement;
        const polylinePoints: string = HalfEdgeUtils.getConverterStationPolyline(
            halfEdge1,
            halfEdge2,
            this.svgParameters.getConverterStationWidth()
        );
        const polyline: SVGGraphicsElement | null = converterStationElement.querySelector('polyline');
        polyline?.setAttribute('points', polylinePoints);
    }

    private redrawLoopEdgeGroup(edges: EdgeMetadata[], position: Point) {
        edges.forEach((edge) => {
            const translation = this.getTranslation(position);
            this.updateSvgElementPosition(edge.svgId, translation);
            this.updateSvgElementPosition(edge.edgeInfo1?.svgId, translation);
            this.updateSvgElementPosition(edge.edgeInfo2?.svgId, translation);
            this.updateSvgElementPosition(edge.edgeInfoMiddle?.svgId, translation);
        });
    }

    private redrawVoltageLevelNode(node: SVGGraphicsElement | null, edges: EdgeMetadata[]) {
        if (!node) return;

        // group other voltage level node edges by bus node
        const busNodeEdges = new Map<string, EdgeMetadata[]>();
        this.addBusNodeEdges(node.id, edges, busNodeEdges);

        const injectionsEdges = new Map<string, InjectionMetadata[]>();
        this.addInjectionEdges(node.id, injectionsEdges);

        if (node.classList.contains('nad-boundary-node')) {
            for (const edge of busNodeEdges.values()) {
                const halfEdges = this.getHalfEdges(edge[0], 0, 1);
                this.redrawBoundaryNode(node, halfEdges[1]);
            }
        }

        // get buses belonging to voltage level
        const busNodes: BusNodeMetadata[] | undefined = this.diagramMetadata?.busNodes.filter(
            (busNode) => busNode.vlNode == node.id
        );
        // if single bus voltage level -> do not redraw anything
        if (busNodes !== undefined && busNodes.length <= 1) {
            return;
        }

        // sort buses by index
        const sortedBusNodes: BusNodeMetadata[] = MetadataUtils.getSortedBusNodes(busNodes);
        const traversingBusEdgesAngles: number[] = [];
        const nodeMetadata: NodeMetadata | undefined = MetadataUtils.getNodeMetadata(node.id, this.diagramMetadata);
        for (let index = 0; index < sortedBusNodes.length; index++) {
            const busNode = sortedBusNodes[index];
            // skip redrawing of first bus or if there are no traversing bus edges
            if (index > 0 && traversingBusEdgesAngles.length > 0) {
                this.redrawBusNode(node, busNode, nodeMetadata, traversingBusEdgesAngles);
            }
            // add angles of edges starting from bus to traversing edges angles
            const busEdges = busNodeEdges.get(busNode.svgId) ?? [];
            busEdges.forEach((edge) => {
                const edgeAngle = this.getEdgeAngle(busNode, edge, edge.svgId, edge.node1 == edge.node2);
                if (edgeAngle !== undefined) {
                    traversingBusEdgesAngles.push(edgeAngle);
                }
            });
            const busInjectionsEdges = injectionsEdges.get(busNode.svgId) ?? [];
            busInjectionsEdges.forEach((inj) => {
                const edgeAngle = this.getInjectionEdgeAngle(inj);
                if (edgeAngle !== undefined) {
                    traversingBusEdgesAngles.push(edgeAngle);
                }
            });
        }
    }

    private getEdgeAngle(busNode: BusNodeMetadata, edge: EdgeMetadata, edgeId: string, isLoopEdge: boolean) {
        const side = busNode.svgId == edge.busNode1 ? '1' : '2';
        const edgeAngles = busNode.svgId == edge.busNode1 ? this.edgeAngles1 : this.edgeAngles2;
        if (!edgeAngles.has(edgeId)) {
            // if not yet stored in angle map -> compute and store it
            const halfEdgeDrawElement: HTMLElement | null = this.getHalfEdgeNode(edgeId, side);
            if (halfEdgeDrawElement != null) {
                const angle = isLoopEdge
                    ? SvgUtils.getPathAngle(halfEdgeDrawElement)
                    : SvgUtils.getPolylineAngle(halfEdgeDrawElement);
                if (angle != null) {
                    edgeAngles.set(edgeId, angle);
                }
            }
        }
        return edgeAngles.get(edgeId);
    }

    private getInjectionEdgeAngle(injection: InjectionMetadata) {
        const injectionEdgeDrawElement: HTMLElement | null = <HTMLElement>(
            (this.svgDiv.querySelector(`#${CSS.escape(injection.svgId)} polyline.nad-edge-path`) as Element)
        );
        if (injectionEdgeDrawElement != null) {
            return SvgUtils.getPolylineAngle(injectionEdgeDrawElement) ?? undefined;
        }
        return undefined;
    }

    private redrawBusNode(
        node: SVGGraphicsElement,
        busNode: BusNodeMetadata,
        nodeMetadata: NodeMetadata | undefined,
        traversingBusEdgesAngles: number[]
    ) {
        const busNodeRadius = MetadataUtils.getNodeRadius(busNode, nodeMetadata, this.svgParameters);
        const edgeAngles = [...traversingBusEdgesAngles].sort((a, b) => a - b);
        edgeAngles.push(edgeAngles[0] + 2 * Math.PI);
        const path: string = DiagramUtils.getFragmentedAnnulusPath(
            edgeAngles,
            busNodeRadius,
            this.svgParameters.getNodeHollowWidth()
        );
        const busElement: HTMLElement | null = <HTMLElement>node.querySelectorAll('.nad-busnode')[busNode.index];
        if (busElement != null) {
            busElement.setAttribute('d', path);
        }
    }

    private redrawBothVoltageLevelNodes(edge: EdgeMetadata) {
        this.redrawOtherVoltageLevelNode(edge, edge.node2);
        this.redrawOtherVoltageLevelNode(edge, edge.node1);
    }

    private redrawOtherVoltageLevelNode(edge: EdgeMetadata, vlNodeId: string) {
        const otherNodeId = vlNodeId === edge.node1 ? edge.node2 : edge.node1;
        // a dragged node is redrawn when it is updated itself
        if (this.draggedNodes.has(otherNodeId)) return;
        const otherNode: SVGGraphicsElement | null = this.svgDiv.querySelector("[id='" + otherNodeId + "']");
        if (!otherNode) return;

        // redraw other voltage level node
        this.redrawVoltageLevelNode(otherNode, this.getEdgesMetadata(otherNodeId));
    }

    private addBusNodeEdges(nodeId: string, edges: EdgeMetadata[], busNodeEdges: Map<string, EdgeMetadata[]>) {
        // group other voltage level node edges by bus node
        edges.forEach((edge) => {
            if (edge.node1 == edge.node2) {
                // loop edge
                this.addBusNodeEdge(edge.busNode1, edge, busNodeEdges);
                this.addBusNodeEdge(edge.busNode2, edge, busNodeEdges);
            } else {
                const busNodeId = edge.node1 == nodeId ? edge.busNode1 : edge.busNode2;
                this.addBusNodeEdge(busNodeId, edge, busNodeEdges);
            }
        });
    }

    private redrawThreeWtEdge(node: NodeMetadata, edge: EdgeMetadata) {
        const edgeNode: SVGGraphicsElement | null = this.svgDiv.querySelector("[id='" + edge.svgId + "']");
        const twtEdge: HTMLElement = <HTMLElement>edgeNode?.firstElementChild;
        if (!twtEdge) return;

        // compute polyline points
        const threeWtMoved = edge.node1 != node.svgId;
        const halfEdge = HalfEdgeUtils.getThreeWtHalfEdge(
            SvgUtils.getPolylinePoints(twtEdge),
            edge,
            threeWtMoved,
            this.initialPosition,
            this.diagramMetadata,
            this.svgParameters
        );
        if (!halfEdge) return;

        // move polyline
        twtEdge.setAttribute('points', DiagramUtils.getFormattedPolyline(halfEdge.edgePoints));

        // redraw edge arrow and label
        this.redrawEdgeArrowAndLabels(halfEdge);

        // store edge angles, to use them for bus node redrawing
        this.edgeAngles1.set(edge.svgId, HalfEdgeUtils.getEdgeStartAngle(halfEdge));
    }

    private redrawBoundaryNode(node: SVGGraphicsElement | null, halfEdge: HalfEdge | null) {
        if (!node || !halfEdge) return;

        const edgeStartAngle = DiagramUtils.getAngle(halfEdge.edgePoints[0], halfEdge.edgePoints[1]);
        const path: string = DiagramUtils.getBoundarySemicircle(edgeStartAngle, halfEdge.busOuterRadius);
        const pathElement: HTMLElement | null = <HTMLElement>node.firstElementChild;
        if (pathElement?.tagName == 'path') {
            pathElement.setAttribute('d', path);
        }
    }

    private callClickNodeCallback(mousePosition: Point) {
        // call the click node callback, if defined
        if (this.onClickNodeCallback != null) {
            const nodeSvgId = this.getNodeId(this.selectedElement);
            // get clicked node from metadata
            const node: NodeMetadata | undefined = this.diagramMetadata?.nodes.find((node) => node.svgId == nodeSvgId);
            if (node != null) {
                this.onClickNodeCallback(node.equipmentId, node.svgId, mousePosition);
            }
        }
    }

    // a selected text node stands for the voltage level node it labels
    private getNodeId(selectableElement: SVGElement | null = null): string | undefined {
        return SvgUtils.isTextNode(selectableElement)
            ? this.diagramMetadata?.textNodes.find((textNode) => textNode.svgId == selectableElement?.id)?.vlNode
            : selectableElement?.id;
    }

    public getCurrentlyMaxDisplayedSize(): number {
        const viewbox = this.getViewBox();
        return Math.max(viewbox?.height || 0, viewbox?.width || 0);
    }

    public checkAndUpdateLevelOfDetail() {
        const maxDisplayedSize = this.getCurrentlyMaxDisplayedSize();
        const previousMaxDisplayedSize = this.getPreviousMaxDisplayedSize();
        // in case of bad or unset values NaN or Infinity, this condition is skipped and the function behaves as if zoom changed
        if (
            Math.abs(previousMaxDisplayedSize - maxDisplayedSize) / previousMaxDisplayedSize <
            dynamicCssRulesUpdateThreshold
        ) {
            return;
        }
        this.setPreviousMaxDisplayedSize(maxDisplayedSize);

        if (this.nadViewerParameters.getAdaptiveTextZoom().enabled) {
            this.adaptiveZoomViewboxUpdate(maxDisplayedSize);
        }

        if (this.nadViewerParameters.getEnableLevelOfDetail() && this.innerSvg) {
            const zoomLevel = this.getZoomLevel(maxDisplayedSize);
            const isZoomLevelClassDefined = [...this.innerSvg.classList].some((c) =>
                c.startsWith(NetworkAreaDiagramViewer.ZOOM_CLASS_PREFIX)
            );
            if (!isZoomLevelClassDefined || zoomLevel != this.lastZoomLevel) {
                this.innerSvg.setAttribute('class', NetworkAreaDiagramViewer.ZOOM_CLASS_PREFIX + zoomLevel);
                this.lastZoomLevel = zoomLevel;
            }
        }
    }

    private getZoomLevel(maxDisplayedSize: number): number {
        for (const zoomLevel of this.zoomLevels) {
            if (maxDisplayedSize >= zoomLevel) {
                return zoomLevel;
            }
        }
        return 0;
    }

    private getNodeMap(): Map<string, NodeMetadata> {
        if (this.nodeMap) return this.nodeMap;

        const map = new Map<string, NodeMetadata>();
        const nodes = this.diagramMetadata?.nodes ?? [];
        for (const n of nodes) {
            map.set(n.svgId, n);
        }
        this.nodeMap = map;
        return map;
    }

    private getElementsInViewbox(viewBox: ViewBox | undefined, tolerance = 0) {
        const metadata = this.diagramMetadata;
        if (!viewBox || !metadata) {
            return { nodes: [], edges: [] };
        }

        const { nodes = [], edges = [] } = metadata;

        const x = viewBox?.x ?? 0;
        const y = viewBox?.y ?? 0;
        const width = viewBox?.width ?? 0;
        const height = viewBox?.height ?? 0;

        const minX = x - tolerance;
        const maxX = x + width + tolerance;
        const minY = y - tolerance;
        const maxY = y + height + tolerance;

        const nodeMap = this.getNodeMap();

        const visibleNodes: NodeMetadata[] = [];
        const visibleNodeIds = new Set<string>();

        for (const node of nodes) {
            if (!node.invisible && node.x >= minX && node.x <= maxX && node.y >= minY && node.y <= maxY) {
                visibleNodes.push(node);
                visibleNodeIds.add(node.svgId);
            }
        }

        const visibleEdges = [];
        for (const edge of edges) {
            const s1 = nodeMap.get(edge.node1);
            const s2 = nodeMap.get(edge.node2);
            if (!s1 || !s2) continue;

            if (visibleNodeIds.has(s1.svgId) || visibleNodeIds.has(s2.svgId)) {
                visibleEdges.push(edge);
            }
        }

        return { nodes: visibleNodes, edges: visibleEdges };
    }

    private createLegendBox(textNode: TextNodeMetadata, busNodes: BusNodeMetadata[], node: NodeMetadata) {
        if (this.hasTextNode(textNode)) {
            return;
        }

        const newTextElement = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
        newTextElement.setAttribute('y', DiagramUtils.getFormattedValue(node.y + textNode.shiftY));
        newTextElement.setAttribute('x', DiagramUtils.getFormattedValue(node.x + textNode.shiftX));
        newTextElement.setAttribute('height', '1');
        newTextElement.setAttribute('width', '1');
        newTextElement.id = textNode.svgId;

        const newDivElement = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
        node.classes?.forEach((cls) => {
            newDivElement.classList.add(cls);
        });
        newDivElement.classList.add('nad-label-box');
        newTextElement.appendChild(newDivElement);

        this.textNodesSection?.appendChild(newTextElement);

        if (node.legendHeader) {
            node.legendHeader.forEach((header) => {
                newDivElement.appendChild(this.createTextHeader(header));
            });
        } else {
            newDivElement.appendChild(this.createTextHeader(textNode.equipmentId));
        }

        const busNodesFiltered = busNodes.filter((busNodeMetadata) => busNodeMetadata.legend);
        for (const busNode of busNodesFiltered) {
            const newBusDivElement = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
            newBusDivElement.classList.add('nad-bus-descr');
            const newBusLegendElement = document.createElementNS('http://www.w3.org/1999/xhtml', 'span');

            busNode.classes?.forEach((cls) => {
                newBusLegendElement.classList.add(cls);
            });
            newBusLegendElement.classList.add('nad-legend-square');
            if (busNode.style) {
                newBusLegendElement.setAttribute('style', busNode.style);
            }
            const textNode = document.createTextNode(busNode.legend ?? '');
            newBusDivElement?.appendChild(newBusLegendElement);
            newBusDivElement?.appendChild(textNode);
            newDivElement.appendChild(newBusDivElement);
        }
        node.legendFooter?.forEach((footer) => {
            newDivElement.appendChild(this.createTextHeader(footer));
        });

        return newTextElement;
    }

    private createTextHeader(header: string): HTMLElement {
        const newHeaderElement = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
        newHeaderElement.textContent = header;
        return newHeaderElement;
    }

    private createLegendEdge(textNode: TextNodeMetadata, busNodes: BusNodeMetadata[], node: NodeMetadata) {
        if (this.hasTextEdge(node)) {
            return;
        }

        // compute legend edge start and end oints
        const nodePoint = new Point(node.x, node.y);
        const endTextEdge = new Point(node.x + textNode.connectionShiftX, node.y + textNode.connectionShiftY);
        const nbNeighbours = busNodes !== undefined && busNodes.length > 1 ? busNodes.length - 1 : 0;
        const voltageLevelCircleRadius = DiagramUtils.getVoltageLevelCircleRadius(
            nbNeighbours,
            node?.fictitious,
            this.svgParameters
        );
        const startTextEdge = DiagramUtils.getPointAtDistance(nodePoint, endTextEdge, voltageLevelCircleRadius);

        //create the legend edge element in the DOM
        const newLegendEdgeElement = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        newLegendEdgeElement.id = node?.legendEdgeSvgId ?? '';
        const polyline = DiagramUtils.getFormattedPolyline([startTextEdge, endTextEdge]);
        newLegendEdgeElement.setAttribute('points', polyline);

        this.textEdgesSection?.appendChild(newLegendEdgeElement);
        return newLegendEdgeElement;
    }

    private hasEdgeInfo(edgeInfo: EdgeInfoMetadata): boolean {
        return !!this.getEdgeInfo(edgeInfo.svgId);
    }

    private getEdgeInfo(edgeInfoSvgId: string): SVGElement | null {
        return <SVGElement>this.edgeInfosSection?.querySelector(":scope > [id='" + edgeInfoSvgId + "']") ?? null;
    }

    private hasTextNode(textNode: TextNodeMetadata) {
        return !!this.textNodesSection?.querySelector(":scope > [id='" + textNode.svgId + "']");
    }

    private hasTextEdge(node: NodeMetadata): boolean {
        return !!this.textEdgesSection?.querySelector(":scope > [id='" + node.legendEdgeSvgId + "']");
    }

    private getHalfEdgesForEdgeInfos(edge: EdgeMetadata) {
        let halfEdges;

        //detect a loop
        if (edge.node1 == edge.node2) {
            const edgeElement: SVGGraphicsElement | null = this.svgDiv.querySelector("[id='" + edge.svgId + "']");

            halfEdges = HalfEdgeUtils.getHalfEdgesLoop(edge, this.diagramMetadata, edgeElement, this.svgParameters);
        } else {
            const groupedEdgesIndex = this.buildGroupedEdgesIndexMap();

            let iEdge = 0;
            let nbGroupedEdges = 1;
            const groupedEdges = groupedEdgesIndex.get(MetadataUtils.getGroupedEdgesIndexKey(edge));
            if (groupedEdges && groupedEdges.length > 0) {
                const i = groupedEdges.indexOf(edge.equipmentId);
                if (i !== -1) {
                    iEdge = i;
                    nbGroupedEdges = groupedEdges.length;
                }
            }
            // We don't need to consider this.initialPosition and this.draggedElement here,
            // during the adaptiveTextZoom update, edges are not moved by dragging.
            // getHalfEdgesForEdgeInfos is only used for edge infos position update.
            halfEdges = this.getHalfEdges(edge, iEdge, nbGroupedEdges, undefined, undefined, null);
        }
        return halfEdges;
    }

    private createEdgeInfos(edge: EdgeMetadata, maxDisplayedSize: number): void {
        const halfEdges = this.getHalfEdgesForEdgeInfos(edge);
        const adaptiveTextZoom = this.nadViewerParameters.getAdaptiveTextZoom();

        if (edge.edgeInfo1 && halfEdges[0] && maxDisplayedSize <= adaptiveTextZoom.edgeSideLabelThreshold) {
            const edgeValue1 = Number(edge.edgeInfo1?.labelB);
            this.setBranchSideLabel(
                edge,
                halfEdges[0],
                edge.edgeInfo1,
                '1',
                Number.isNaN(edgeValue1) ? (edge.edgeInfo1?.labelB ?? '') : edgeValue1,
                true
            );
        }

        if (edge.edgeInfo2 && halfEdges[1] && maxDisplayedSize <= adaptiveTextZoom.edgeSideLabelThreshold) {
            const edgeValue2 = Number(edge.edgeInfo2?.labelB);
            this.setBranchSideLabel(
                edge,
                halfEdges[1],
                edge.edgeInfo2,
                '2',
                Number.isNaN(edgeValue2) ? (edge.edgeInfo2?.labelB ?? '') : edgeValue2,
                true
            );
        }

        if (
            edge.edgeInfoMiddle &&
            maxDisplayedSize <=
                Math.max(adaptiveTextZoom.edgeMiddleLabelThreshold, adaptiveTextZoom.edgeMiddleArrowThreshold)
        ) {
            const showArrow = maxDisplayedSize <= adaptiveTextZoom.edgeMiddleArrowThreshold;
            const showLabel = maxDisplayedSize <= adaptiveTextZoom.edgeMiddleLabelThreshold;
            this.setBranchMiddleLabel(edge, halfEdges[0], halfEdges[1], edge.edgeInfoMiddle, showArrow, showLabel);
        }
    }

    private createEdgesInfos(edges: EdgeMetadata[], maxDisplayedSize: number): void {
        for (const edge of edges) {
            if (
                (edge.edgeInfo1 && !this.hasEdgeInfo(edge.edgeInfo1)) ||
                (edge.edgeInfo2 && !this.hasEdgeInfo(edge.edgeInfo2)) ||
                (edge.edgeInfoMiddle && !this.hasEdgeInfo(edge.edgeInfoMiddle))
            ) {
                this.createEdgeInfos(edge, maxDisplayedSize);
            }
        }
    }

    private static readonly TRANSLATE_POINT_REGEX = /translate\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/;

    private removeEdgeInfoItems(viewBox: ViewBox | undefined): void {
        if (!viewBox) return;

        const xMax = viewBox.x + viewBox.width;
        const yMax = viewBox.y + viewBox.height;

        for (const g of this.getOrCreateEdgeInfosSection().querySelectorAll<SVGGElement>(':scope > g')) {
            const transform = g.getAttribute('transform');
            if (!transform) continue;

            const parsed = NetworkAreaDiagramViewer.TRANSLATE_POINT_REGEX.exec(transform);
            if (!parsed) continue;

            const x = Number.parseFloat(parsed[1]);
            const y = Number.parseFloat(parsed[2]);

            if (x < viewBox.x || x > xMax || y < viewBox.y || y > yMax) {
                g.remove();
            }
        }
    }

    private filterLegends(nodeList: NodeMetadata[]): void {
        const validLegendIds = new Set(nodeList.map((n) => n.legendSvgId));
        const validLegendEdgeIds = new Set(nodeList.map((n) => n.legendEdgeSvgId));

        // filter legends
        this.getOrCreateTextNodesSection()
            .querySelectorAll('foreignObject[id]')
            ?.forEach((textBox) => {
                if (!validLegendIds.has(textBox.id)) {
                    textBox.remove();
                }
            });

        // filter legend edges
        this.getOrCreateTextEdgesSection()
            .querySelectorAll('polyline[id]')
            ?.forEach((polyline) => {
                if (!validLegendEdgeIds.has(polyline.id)) {
                    polyline.remove();
                }
            });
    }

    // filter edge info items that fall outside the viewbox
    private filterEdgeInfos(
        edges: EdgeMetadata[],
        viewBox: ViewBox | undefined,
        maxDisplayedSize: number,
        adaptiveTextZoom: Required<AdaptiveTextZoomOptions>
    ): void {
        this.removeEdgeInfoItems(viewBox);

        const shouldRemoveSideInfos = maxDisplayedSize > adaptiveTextZoom.edgeSideLabelThreshold;
        const shouldRemoveMiddleInfo =
            maxDisplayedSize >
            Math.min(adaptiveTextZoom.edgeMiddleLabelThreshold, adaptiveTextZoom.edgeMiddleArrowThreshold);

        for (const edge of edges) {
            if (shouldRemoveSideInfos) {
                if (edge.edgeInfo1) {
                    this.getEdgeInfo(edge.edgeInfo1.svgId)?.remove();
                }
                if (edge.edgeInfo2) {
                    this.getEdgeInfo(edge.edgeInfo2.svgId)?.remove();
                }
            }
            if (shouldRemoveMiddleInfo && edge.edgeInfoMiddle) {
                this.getEdgeInfo(edge.edgeInfoMiddle.svgId)?.remove();
            }
        }
    }

    private updateAdaptiveEdgeInfos(
        edges: EdgeMetadata[],
        viewBox: ViewBox | undefined,
        maxDisplayedSize: number,
        adaptiveTextZoom: Required<AdaptiveTextZoomOptions>
    ): void {
        this.filterEdgeInfos(edges, viewBox, maxDisplayedSize, adaptiveTextZoom);
        this.createEdgesInfos(edges, maxDisplayedSize);
    }

    private updateAdaptiveLegends(
        nodeList: NodeMetadata[],
        maxDisplayedSize: number,
        adaptiveTextZoom: Required<AdaptiveTextZoomOptions>
    ): void {
        if (maxDisplayedSize > adaptiveTextZoom.threshold) {
            this.textNodesSection?.replaceChildren();
            this.textEdgesSection?.replaceChildren();
            return;
        }

        this.filterLegends(nodeList);

        for (const node of nodeList) {
            const textNode = this.diagramMetadata?.textNodes.find((tNode) => tNode.svgId === node.legendSvgId);
            if (textNode) {
                const busNodes: BusNodeMetadata[] =
                    this.diagramMetadata?.busNodes.filter((busNode) => busNode.vlNode == node.svgId) ?? [];

                this.createLegendBox(textNode, busNodes, node);
                this.createLegendEdge(textNode, busNodes, node);
            }
        }
    }

    private adaptiveZoomViewboxUpdate(maxDisplayedSize: number) {
        const adaptiveTextZoom = this.nadViewerParameters.getAdaptiveTextZoom();

        // above the largest configured threshold, nothing needs to be displayed: clear everything
        const maxThreshold = Math.max(
            adaptiveTextZoom.threshold,
            adaptiveTextZoom.edgeSideLabelThreshold,
            adaptiveTextZoom.edgeMiddleLabelThreshold,
            adaptiveTextZoom.edgeMiddleArrowThreshold
        );
        if (maxDisplayedSize > maxThreshold) {
            this.edgeInfosSection?.replaceChildren();
            this.textEdgesSection?.replaceChildren();
            this.textNodesSection?.replaceChildren();
            return;
        }

        const containerRect = this.container.getBoundingClientRect();
        const viewBox = SvgUtils.computeVisibleArea(this.getViewBox(), containerRect.width, containerRect.height);

        const containedElementList = this.getElementsInViewbox(viewBox, 50);
        const containedNodeList = containedElementList.nodes;
        const containedEdgeList = containedElementList.edges;

        this.updateAdaptiveLegends(containedNodeList, maxDisplayedSize, adaptiveTextZoom);
        this.updateAdaptiveEdgeInfos(containedEdgeList, viewBox, maxDisplayedSize, adaptiveTextZoom);

        // highlight the selected nodes and legends drawn again
        this.selectedNodeIds.forEach((nodeId) => this.setNodeSelectedClass(nodeId, true));
    }

    public setJsonBranchStates(branchStates: string) {
        const branchStatesArray: BranchState[] = JSON.parse(branchStates);
        this.setBranchStates(branchStatesArray);
    }

    private buildGroupedEdgesIndexMap(): Map<string, string[]> {
        if (!this.groupedEdgesIndexMap) {
            this.groupedEdgesIndexMap = new Map();

            for (const edge of this.diagramMetadata?.edges ?? []) {
                if (edge.node1 !== edge.node2) {
                    const key = MetadataUtils.getGroupedEdgesIndexKey(edge);
                    const group = this.groupedEdgesIndexMap.get(key) ?? [];
                    group.push(edge.equipmentId);
                    this.groupedEdgesIndexMap.set(key, group);
                }
            }
        }
        return this.groupedEdgesIndexMap;
    }

    public setBranchStates(branchStates: BranchState[]) {
        const groupedEdgesIndex = this.buildGroupedEdgesIndexMap();

        branchStates.forEach((branchState) => {
            if (!this.edgesMap.has(branchState.branchId)) {
                const edge = (this.diagramMetadata?.edges ?? []).find(
                    (edge) => edge.equipmentId == branchState.branchId
                );
                if (edge === undefined) {
                    console.warn(`Skipping updating branch ${branchState.branchId} labels: branch not found`);
                    return;
                }
                if (edge.node1 == edge.node2) {
                    console.warn(`Skipping updating branch ${branchState.branchId} labels: not supported for loops`);
                    return;
                }
                this.edgesMap.set(branchState.branchId, edge);
            }

            const edgeId = this.edgesMap.get(branchState.branchId)?.svgId ?? '-1';
            const edge: EdgeMetadata | undefined = this.diagramMetadata?.edges.find((edge) => edge.svgId == edgeId);
            if (!edge) {
                console.warn(`Skipping updating branch ${branchState.branchId} label: edge metadata missing`);
                return;
            }

            // update the bus connection in the edge metadata prior to the halfEdge computation
            this.setBranchBusConnection(edge, branchState.branchId, '1', branchState.connectedBus1);
            this.setBranchBusConnection(edge, branchState.branchId, '2', branchState.connectedBus2);

            // detect if edge has parallel edges and call this.getHalfEdge, with the correct iEdge and nbGroupedEdges
            let iEdge = 0;
            let nbGroupedEdges = 1;
            const groupedEdges = groupedEdgesIndex.get(MetadataUtils.getGroupedEdgesIndexKey(edge));
            if (groupedEdges && groupedEdges.length > 0) {
                const i = groupedEdges.indexOf(edge.equipmentId);
                if (i !== -1) {
                    iEdge = i;
                    nbGroupedEdges = groupedEdges.length;
                }
            }
            const halfEdges = this.getHalfEdges(edge, iEdge, nbGroupedEdges);

            // only redraw the branch edge if there was a change in the branch connection
            if (branchState.connectedBus1 || branchState.connectedBus2) {
                this.redrawBranchEdge(edge, halfEdges[0], halfEdges[1]);
            }

            this.setBranchSideLabel(edge, halfEdges[0], edge.edgeInfo1, '1', branchState.value1);
            this.setBranchSideLabel(edge, halfEdges[1], edge.edgeInfo2, '2', branchState.value2);
            if (halfEdges[0]) {
                this.setBranchSideConnection(branchState.branchId, '1', edgeId, branchState.connected1);
            }
            if (halfEdges[1]) {
                this.setBranchSideConnection(branchState.branchId, '2', edgeId, branchState.connected2);
            }
        });
    }

    public setJsonVoltageLevelStates(voltageLevelStates: string) {
        const voltageLevelStatesArray: VoltageLevelState[] = JSON.parse(voltageLevelStates);
        this.setVoltageLevelStates(voltageLevelStatesArray);
    }

    public setVoltageLevelStates(voltageLevelStates: VoltageLevelState[]) {
        voltageLevelStates.forEach((vlState) => {
            const textNodeMetadata: TextNodeMetadata | undefined = this.diagramMetadata?.textNodes.find(
                (tnm) => tnm.equipmentId == vlState.voltageLevelId
            );
            if (!textNodeMetadata) {
                console.warn(`Text node for ${vlState.voltageLevelId} not found`);
                return;
            }

            const textNodeElement = this.container.querySelector(`[id='${textNodeMetadata.svgId}']`);
            if (!textNodeElement) {
                console.warn(`Text node element ${textNodeMetadata.svgId} not found in DOM`);
                return;
            }

            // Get all buses for this voltage level
            const vlBusNodes = this.diagramMetadata?.busNodes.filter((bus) => bus.vlNode === textNodeMetadata.vlNode);
            if (!vlBusNodes || vlBusNodes.length === 0) {
                console.warn(`No bus nodes found for voltage level ${vlState.voltageLevelId}`);
                return;
            }

            // Get span elements
            const spans = textNodeElement.querySelectorAll('div span');

            vlState.busValue.forEach((busValue) => {
                // Find the bus node metadata by id
                const busNode = vlBusNodes.find((bus) => bus.equipmentId === busValue.busId);
                if (!busNode) return;

                const rowIndex = busNode.index;

                if (rowIndex < spans.length) {
                    const div = spans[rowIndex].parentElement;
                    if (
                        div &&
                        div.childNodes.length > 1 &&
                        div.childNodes[div.childNodes.length - 1].nodeType === Node.TEXT_NODE
                    ) {
                        const voltage = busValue.voltage.toFixed(this.svgParameters.getVoltageValuePrecision());
                        const angle = busValue.angle.toFixed(this.svgParameters.getAngleValuePrecision());

                        const newLegend = `${voltage} kV / ${angle}°`;
                        div.childNodes[div.childNodes.length - 1].textContent = newLegend;
                        busNode.legend = newLegend;
                    }
                }
            });
        });
    }

    private setBranchSideLabel(
        edge: EdgeMetadata,
        halfEdge: HalfEdge | null,
        edgeInfoMetadata: EdgeInfoMetadata | undefined,
        side: string,
        value: number | string,
        preserveExistingDirection: boolean = false
    ) {
        if (!halfEdge) return;

        if (!edgeInfoMetadata) {
            edgeInfoMetadata = {
                svgId: crypto.randomUUID(),
                infoTypeB: 'ActivePower',
            };
            if (side == '1') {
                edge.edgeInfo1 = edgeInfoMetadata;
            } else {
                edge.edgeInfo2 = edgeInfoMetadata;
            }
        }
        this.updateEdgeInfoMetadata(edgeInfoMetadata, value, preserveExistingDirection);
        const classes = (side == '1' ? edge.classes1 : edge.classes2) ?? [];
        const edgeInfo = this.getOrCreateEdgeInfo(edgeInfoMetadata, classes);
        if (!halfEdge.edgeInfoId) {
            halfEdge.edgeInfoId = edgeInfo.id;
        }

        if (edgeInfoMetadata.componentType) {
            this.addBranchComponentElement(edgeInfo, edgeInfoMetadata.componentType);
        } else {
            if (edgeInfoMetadata.direction || edgeInfoMetadata.directionB) {
                this.addBranchArrowElement(
                    edgeInfo,
                    edgeInfoMetadata.direction ?? edgeInfoMetadata.directionB,
                    edgeInfoMetadata.infoTypeB,
                    1
                );
            }

            if (edgeInfoMetadata.directionA) {
                this.addBranchArrowElement(edgeInfo, edgeInfoMetadata.directionA, edgeInfoMetadata.infoTypeA, 2);
            }
        }

        this.addBranchLabelElement(edgeInfo, 1, edgeInfoMetadata.infoTypeB, edgeInfoMetadata.labelB);

        if (edgeInfoMetadata.labelA) {
            this.addBranchLabelElement(edgeInfo, 2, edgeInfoMetadata.infoTypeA, edgeInfoMetadata.labelA);
        }

        this.redrawEdgeArrowAndLabels(halfEdge, edgeInfo);
    }

    private updateEdgeInfoMetadata(
        edgeInfoMetadata: EdgeInfoMetadata,
        value: number | string,
        preserveExistingDirection: boolean
    ) {
        edgeInfoMetadata.labelB =
            typeof value === 'number'
                ? value.toFixed(DiagramUtils.getEdgeInfoValuePrecision(edgeInfoMetadata.infoTypeB, this.svgParameters))
                : value;
        const keepExisting = preserveExistingDirection && (edgeInfoMetadata.directionB || edgeInfoMetadata.direction);
        if (!keepExisting) {
            edgeInfoMetadata.direction = typeof value === 'number' ? DiagramUtils.getArrowDirection(value) : undefined;
        }
    }

    private addBranchComponentElement(edgeInfo: SVGElement, componentType: string) {
        const component = ComponentUtils.getComponent(this.componentLibrary, componentType);
        if (component) {
            const edgeInfoComponent = this.getOrCreateEdgeInfoComponent(edgeInfo);
            const trans = new Point(-component.size.width / 2, -component.size.height / 2);
            edgeInfoComponent.setAttribute('transform', 'translate(' + DiagramUtils.getFormattedPoint(trans) + ')');
            edgeInfoComponent.classList.add(component.styleClass);
            component.subComponents.forEach((subComponent) => {
                void ComponentUtils.getComponentPath(
                    subComponent.fileName,
                    this.nadViewerParameters.getSvgUrlResolver()
                ).then((path) => edgeInfoComponent.appendChild(path));
            });
        }
    }

    private addBranchArrowElement(
        edgeInfo: SVGElement,
        direction: string | undefined,
        type: string | undefined,
        i: number
    ) {
        const arrowPath = DiagramUtils.getArrowPath(direction, this.svgParameters);
        if (arrowPath) {
            const edgeInfoArrow = this.getOrCreateEdgeInfoArrow(edgeInfo, i);
            edgeInfoArrow.setAttribute('d', arrowPath);
            edgeInfoArrow.classList.remove(...DiagramUtils.getEdgeInfoClasses());
            const edgeInfoDirectionClass = DiagramUtils.getEdgeInfoDirectionClass(direction);
            if (edgeInfoDirectionClass) {
                edgeInfoArrow.classList.add(edgeInfoDirectionClass);
            }
            const edgeInfoTypeClass = DiagramUtils.getEdgeInfoTypeClass(type);
            if (edgeInfoTypeClass) {
                edgeInfoArrow.classList.add(edgeInfoTypeClass);
            }
        }
    }

    private setBranchMiddleLabel(
        edge: EdgeMetadata,
        halfEdge1: HalfEdge | null,
        halfEdge2: HalfEdge | null,
        edgeInfoMetadata: EdgeInfoMetadata | undefined,
        showArrow: boolean = true,
        showLabel: boolean = true
    ) {
        if (!halfEdge1 && !halfEdge2) {
            return;
        }

        if (!edgeInfoMetadata) {
            edgeInfoMetadata = {
                svgId: crypto.randomUUID(),
                infoTypeA: 'Name',
            };
            edge.edgeInfoMiddle = edgeInfoMetadata;
        }

        // the middle edge info belongs to both sides, so it carries the classes of both
        const classes = [...(edge.classes1 ?? []), ...(edge.classes2 ?? [])];
        const edgeInfo = this.getOrCreateEdgeInfo(edgeInfoMetadata, classes);

        // componentType replaces the arrow, so it follows the same showArrow threshold
        if (showArrow) {
            this.addBranchMiddleArrowOrComponent(edgeInfo, edgeInfoMetadata);
        }

        if (showLabel) {
            this.addBranchMiddleLabels(edgeInfo, edgeInfoMetadata);
        }

        this.redrawMiddleEdgeArrowAndLabels(
            halfEdge1,
            halfEdge2,
            edgeInfo,
            showArrow ? (edgeInfoMetadata.direction ?? edgeInfoMetadata.directionB) : undefined,
            edgeInfoMetadata.directionA,
            showLabel && edgeInfoMetadata.labelA !== undefined && edgeInfoMetadata.labelB !== undefined
        );
    }

    private addBranchMiddleArrowOrComponent(edgeInfo: SVGElement, edgeInfoMetadata: EdgeInfoMetadata) {
        if (edgeInfoMetadata.componentType) {
            this.addBranchComponentElement(edgeInfo, edgeInfoMetadata.componentType);
            return;
        }

        if (edgeInfoMetadata.direction || edgeInfoMetadata.directionB) {
            this.addBranchArrowElement(
                edgeInfo,
                edgeInfoMetadata.direction ?? edgeInfoMetadata.directionB,
                edgeInfoMetadata.infoTypeB,
                1
            );
        }

        if (edgeInfoMetadata.directionA) {
            this.addBranchArrowElement(edgeInfo, edgeInfoMetadata.directionA, edgeInfoMetadata.infoTypeA, 2);
        }
    }

    private addBranchMiddleLabels(edgeInfo: SVGElement, edgeInfoMetadata: EdgeInfoMetadata) {
        let i = 1;
        if (edgeInfoMetadata.labelA && edgeInfoMetadata.labelB) {
            this.addBranchLabelElement(edgeInfo, i++, edgeInfoMetadata.infoTypeB, edgeInfoMetadata.labelB);
        }

        this.addBranchLabelElement(
            edgeInfo,
            i,
            edgeInfoMetadata.infoTypeA ?? edgeInfoMetadata.infoTypeB,
            edgeInfoMetadata.labelA ?? edgeInfoMetadata.labelB
        );
    }

    private addBranchLabelElement(
        edgeInfo: SVGElement,
        i: number,
        type: string | undefined,
        label: string | undefined
    ) {
        const branchLabelElement = this.getOrCreateEdgeInfoText(edgeInfo, i);
        branchLabelElement.classList.remove(...DiagramUtils.getEdgeInfoClasses());
        const edgeInfoClass = DiagramUtils.getEdgeInfoTypeClass(type);
        if (edgeInfoClass) {
            branchLabelElement.classList.add(edgeInfoClass);
        }
        const formattedValue = DiagramUtils.getFormattedInfoLabel(label, type, this.svgParameters);
        branchLabelElement.innerHTML = formattedValue;
    }

    private getOrCreateEdgeInfo(edgeInfoMetadata: EdgeInfoMetadata, classes: string[]): SVGElement {
        const edgeInfo = this.getEdgeInfo(edgeInfoMetadata.svgId);
        if (edgeInfo) {
            return edgeInfo;
        }

        const newEdgeInfo = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        newEdgeInfo.id = edgeInfoMetadata.svgId;
        if (classes.length) {
            newEdgeInfo.classList.add(...classes);
        }
        this.edgeInfosSection?.appendChild(newEdgeInfo);

        return newEdgeInfo;
    }

    private getOrCreateEdgeInfoArrow(edgeInfo: SVGElement, i: number): SVGPathElement {
        let edgeInfoArrow = edgeInfo.querySelector('path:nth-of-type(' + i + ')') as SVGPathElement;
        if (!edgeInfoArrow) {
            edgeInfoArrow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            edgeInfo.appendChild(edgeInfoArrow);
        }
        return edgeInfoArrow;
    }

    private getOrCreateEdgeInfoText(edgeInfo: SVGElement, i: number): SVGTextElement {
        let edgeInfoText = edgeInfo.querySelector('text:nth-of-type(' + i + ')') as SVGTextElement;
        if (!edgeInfoText) {
            edgeInfoText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            edgeInfo.appendChild(edgeInfoText);
        }
        return edgeInfoText;
    }

    private getOrCreateEdgeInfoComponent(edgeInfo: SVGElement) {
        let edgeInfoComponent = edgeInfo.querySelector(':scope > g');
        if (!edgeInfoComponent) {
            edgeInfoComponent = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            edgeInfo.appendChild(edgeInfoComponent);
        }
        return edgeInfoComponent;
    }

    private setBranchSideConnection(branchId: string, side: string, edgeId: string, connected: boolean | undefined) {
        if (connected == undefined) return;

        const halfEdge = this.getHalfEdgeNode(edgeId, side);
        if (halfEdge) {
            if (connected) {
                halfEdge.classList.remove('nad-disconnected');
            } else {
                halfEdge.classList.add('nad-disconnected');
            }
        } else {
            console.warn('Skipping updating branch ' + branchId + ' side ' + side + ' status: edge not found');
        }
    }

    /**
     * Updates the connection between a branch and a bus in the electrical network diagram
     * @param edge - the edge to be modified
     * @param branchId - the ID of the branch
     * @param side - The side of the branch to connect ('1' or '2')
     * @param busId - The ID of the target bus to connect to
     */
    private setBranchBusConnection(edge: EdgeMetadata, branchId: string, side: string, busId: string | undefined) {
        if (!busId) return;

        const targetBusNode = this.diagramMetadata?.busNodes.find((busNode) => busNode.equipmentId === busId);
        if (!targetBusNode) {
            console.warn(
                `Skipping updating branch ${branchId} side ${side} status: Bus ${busId} not found in metadata`
            );
            return;
        }

        const currentBusNodeId = side === '1' ? edge.busNode1 : edge.busNode2;
        const currentBusNode = this.diagramMetadata?.busNodes.find((busNode) => busNode.svgId === currentBusNodeId);

        if (currentBusNode && currentBusNode.vlNode !== targetBusNode.vlNode) {
            console.warn(
                `Skipping updating branch ${branchId} side ${side} status: Cannot connect to bus from different voltage level`
            );
            return;
        }

        if (side === '1') {
            edge.busNode1 = targetBusNode.svgId;
        } else {
            edge.busNode2 = targetBusNode.svgId;
        }

        const vlElement = this.container.querySelector(`[id='${targetBusNode.vlNode}']`) as SVGGraphicsElement;
        if (!vlElement) {
            console.warn(`VoltageLevel ${targetBusNode.vlNode} not found`);
            return;
        }
        this.redrawVoltageLevelNode(vlElement, this.getEdgesMetadata(targetBusNode.vlNode));
    }

    private onMouseRightDown(event: MouseEvent) {
        const mousePosition: Point = this.getMousePosition(event);
        const element = SvgUtils.getRightClickableFrom(event.target as SVGElement) ?? null;
        let elementData = MetadataUtils.getRightClickableElementData(
            element?.id,
            SvgUtils.getElementType(element),
            this.diagramMetadata?.nodes,
            this.diagramMetadata?.textNodes,
            this.diagramMetadata?.edges
        );
        if (!elementData && this.hoveredElement && this.existsNearbyHoveredElement(mousePosition)) {
            const hoverElement = SvgUtils.getRightClickableFrom(this.hoveredElement) ?? null;
            elementData = MetadataUtils.getRightClickableElementData(
                hoverElement?.id,
                SvgUtils.getElementType(hoverElement),
                this.diagramMetadata?.nodes,
                this.diagramMetadata?.textNodes,
                this.diagramMetadata?.edges
            );
        }
        if (!elementData) {
            return;
        }
        this.resetHoverCallback();
        this.onRightClickCallback?.(elementData.svgId, elementData.equipmentId, elementData.type, mousePosition);
    }

    public zoomToFit() {
        const viewBox = MetadataUtils.getViewBox(
            this.diagramMetadata?.nodes,
            this.diagramMetadata?.textNodes,
            this.svgParameters
        );
        this.svgDraw?.viewbox(viewBox.x, viewBox.y, viewBox.width, viewBox.height);
    }

    public zoomIn() {
        const zoom = this.svgDraw?.zoom() ?? 1;
        this.svgDraw?.zoom(1.1 * zoom);
    }

    public zoomOut() {
        const zoom = this.svgDraw?.zoom() ?? 1;
        this.svgDraw?.zoom(0.9 * zoom);
    }

    public saveSvg() {
        this.addStyle();
        const userViewBox: ViewBox = {
            x: this.svgDraw?.viewbox().x ?? 0,
            y: this.svgDraw?.viewbox().y ?? 0,
            width: this.svgDraw?.viewbox().width ?? 0,
            height: this.svgDraw?.viewbox().height ?? 0,
        };
        this.zoomToFit();
        const blobData = [this.getSvg() ?? ''];
        const blob = new Blob(blobData, { type: 'image/svg+xml' });
        this.downloadFile(blob, 'nad.svg');
        this.svgDraw?.viewbox(userViewBox.x, userViewBox.y, userViewBox.width, userViewBox.height);
        this.removeStyle();
    }

    private downloadFile(blob: Blob, filename: string) {
        const a = document.createElement('a');
        a.download = filename;
        a.href = URL.createObjectURL(blob);
        a.click();
        a.remove();
    }

    private addStyle() {
        // add style, if not present
        if (this.svgParameters.getCssLocation() == CssLocationEnum.EXTERNAL_NO_IMPORT) {
            const styleElement = SvgUtils.getStyle(document.styleSheets, this.svgDraw?.node);
            const gElement = this.svgDraw?.node.querySelector('g');
            gElement?.before(styleElement);
        }
    }

    private removeStyle() {
        // remove style, if added
        if (this.svgParameters.getCssLocation() == CssLocationEnum.EXTERNAL_NO_IMPORT) {
            const styleElement: HTMLElement | null = this.svgDiv.querySelector('style');
            styleElement?.remove();
        }
    }

    public savePng(backgroundColor?: string) {
        this.copyPng(true, backgroundColor);
    }

    public screenshot(backgroundColor?: string) {
        this.copyPng(false, backgroundColor);
    }

    private copyPng(copyToFile: boolean, backgroundColor?: string) {
        this.addStyle();
        this.addBackgroundColor(backgroundColor);
        const svgXml = SvgUtils.getSvgXml(this.getSvg());
        const image = new Image();
        image.src = svgXml;
        image.onload = async () => {
            const png = SvgUtils.getPngFromImage(image);
            const blob = SvgUtils.getBlobFromPng(png);
            if (copyToFile) {
                this.downloadFile(blob, 'nad.png');
            } else {
                await this.copyToClipboard(blob);
            }
        };
        this.removeBackgroundColor(backgroundColor);
        this.removeStyle();
    }

    private addBackgroundColor(backgroundColor?: string) {
        if (backgroundColor) {
            this.svgDraw?.node.style.setProperty('background-color', backgroundColor);
        }
    }

    private removeBackgroundColor(backgroundColor?: string) {
        if (backgroundColor) {
            this.svgDraw?.node.style.removeProperty('background-color');
        }
    }

    private async copyToClipboard(blob: Blob) {
        await navigator.clipboard
            .write([
                new ClipboardItem({
                    [blob.type]: blob,
                }),
            ])
            .then(() => {
                const keyframes = [
                    { backgroundColor: 'gray', offset: 0 },
                    { backgroundColor: 'white', offset: 0.5 },
                ];
                const timing = { duration: 500, iterations: 1 };
                this.svgDiv.animate(keyframes, timing);
            });
    }

    private handleHighlightableElementHover(element: SVGElement, mousePosition: Point): void {
        if (SvgUtils.isTextNode(element)) {
            const textNode = this.diagramMetadata?.textNodes.find((node) => node.svgId === element.id);
            if (textNode) {
                this.highlightRelatedElements(textNode);
                this.debounceToggleHoverCallback(
                    true,
                    mousePosition,
                    textNode.equipmentId,
                    ElementType[ElementType.TEXT_NODE]
                );
            }
        } else if (SvgUtils.isVoltageLevelElement(element)) {
            const vlNode = this.diagramMetadata?.nodes.find((node) => node.svgId === element.id);
            if (vlNode) {
                this.highlightRelatedElements(vlNode);
                this.debounceToggleHoverCallback(
                    true,
                    mousePosition,
                    vlNode.equipmentId,
                    ElementType[ElementType.VOLTAGE_LEVEL]
                );
            }
        }
    }

    private handleInjectionHover(element: SVGElement, mousePosition: Point) {
        const injection = this.diagramMetadata?.injections?.find((inj) => inj.svgId === element.id);
        if (injection) {
            const equipmentId = injection.equipmentId ?? '';
            const equipmentType = injection.componentType ?? '';
            this.debounceToggleHoverCallback(true, mousePosition, equipmentId, equipmentType);
        }
    }

    private handleEdgeHover(element: SVGElement, mousePosition: Point): void {
        const edge = this.diagramMetadata?.edges.find((edge) => edge.svgId === element.id);
        if (edge) {
            const equipmentId = edge.equipmentId ?? '';
            const edgeType = MetadataUtils.getStringEdgeType(edge) ?? '';
            this.debounceToggleHoverCallback(true, mousePosition, equipmentId, edgeType);

            // Show preview points for bending if bend lines is enabled and edge is bendable
            if (this.bendLines) {
                const isBendable = this.bendableLines.includes(edge.svgId);
                if (isBendable) {
                    this.showEdgePreviewPoints(edge);
                }
            }
        }
    }

    private highlightRelatedElements(element: NodeMetadata | TextNodeMetadata): void {
        if (!this.diagramMetadata) return;

        const vlNodeId = 'vlNode' in element ? element.vlNode : element.svgId;
        const relatedBusNodes = this.diagramMetadata.busNodes.filter((busNode) => busNode.vlNode === vlNodeId);
        const relatedTextNode = this.diagramMetadata.textNodes.find((textNode) => textNode.vlNode === vlNodeId);

        relatedBusNodes.forEach((busNode) => this.addHighlightBusClass(busNode.svgId));
        if (relatedTextNode) {
            this.addHighlightTextClass(relatedTextNode.svgId);
        }
    }

    private addHighlightBusClass(svgId: string) {
        const element = this.svgDiv.querySelector(`[id='${svgId}']`);
        if (element) {
            element.classList.add('nad-busnode-highlight');
        }
    }
    private addHighlightTextClass(svgId: string) {
        const element = this.svgDiv.querySelector(`[id='${svgId}']`);
        if (element?.firstElementChild) {
            element.firstElementChild.classList.add('nad-textnode-highlight');
        }
    }

    private clearHighlights() {
        const highlightedBusElements = this.svgDiv.querySelectorAll('.nad-busnode-highlight');
        const highlightedTextElements = this.svgDiv.querySelectorAll('.nad-textnode-highlight');
        highlightedBusElements.forEach((element) => {
            element.classList.remove('nad-busnode-highlight');
        });
        highlightedTextElements.forEach((element) => {
            element.classList.remove('nad-textnode-highlight');
        });
    }

    private enableLineBending() {
        const linesPointsElement = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        linesPointsElement.classList.add('nad-line-points');
        const bendableEdges = MetadataUtils.getBendableLines(this.diagramMetadata?.edges);
        for (const edge of bendableEdges) {
            if (edge.bendingPoints) {
                for (let index = 0; index < edge.bendingPoints.length; index++) {
                    this.addLinePoint(
                        edge.svgId,
                        index,
                        new Point(edge.bendingPoints[index].x, edge.bendingPoints[index].y),
                        linesPointsElement
                    );
                }
                this.bendableLines.push(edge.svgId);
            } else {
                this.bendableLines.push(edge.svgId);
            }
        }
        if (this.bendableLines.length > 0) {
            this.bendLines = true;
            this.svgDraw?.node.firstElementChild?.appendChild(linesPointsElement);
        }
    }

    private addLinePoint(
        lineId: string,
        index: number,
        point: Point,
        linePointsElement?: SVGElement | null
    ): SVGElement {
        linePointsElement ??= this.svgDraw?.node.querySelector('.nad-line-points');
        const pointElement = SvgUtils.createLinePointElement(lineId, point, index, false, this.linePointIndexMap);
        linePointsElement?.appendChild(pointElement);
        return pointElement;
    }

    private disableLineBending() {
        const linePointsElement = this.svgDraw?.node.querySelector('.nad-line-points');
        linePointsElement?.remove();
        this.linePointIndexMap.clear();
        this.bendableLines = [];
        this.bendLines = false;
    }

    private createEdgeBendPoint(bendableElem: SVGElement | undefined, event: MouseEvent) {
        if (!bendableElem) {
            return;
        }

        this.ctm = this.svgDraw?.node.getScreenCTM(); // used to compute mouse movement
        const mousePosition = this.getMousePosition(event);
        const pointElement = this.addLinePoint(bendableElem.id, -1, mousePosition); // add line point, to be moved

        this.initDrag(pointElement);
        this.onDragStart();

        this.updateEdgeMetadata(pointElement as SVGGraphicsElement, mousePosition, LineOperation.BEND);
    }

    private onStraightenStart(bendableElem: SVGElement | undefined) {
        if (!bendableElem) {
            return;
        }
        const edgeId = bendableElem.id ? this.linePointIndexMap.get(bendableElem.id)?.edgeId : '-1';
        const edge: EdgeMetadata | undefined = this.diagramMetadata?.edges.find((edge) => edge.svgId == edgeId);
        if (edge?.bendingPoints == undefined) {
            return;
        }
        this.disablePanzoom(); // to avoid panning the whole SVG when straightening a line
        this.straightenedElement = bendableElem as SVGGraphicsElement; // element to be straightened
    }

    private updateEdgeMetadata(
        linePointElement: SVGGraphicsElement,
        position: Point | null,
        lineOperation: LineOperation
    ) {
        const edge: EdgeMetadata | undefined = this.diagramMetadata?.edges.find(
            (edge) => edge.svgId == this.linePointIndexMap.get(linePointElement.id)?.edgeId
        );
        if (edge) {
            if (position && lineOperation == LineOperation.BEND) {
                this.updateEdgeMetadataWhenBending(edge, linePointElement, position);
            } else {
                this.updateEdgeMetadataWhenStraightening(edge, linePointElement);
            }
        }
    }

    private updateEdgeMetadataWhenBending(edge: EdgeMetadata, linePointElement: SVGGraphicsElement, position: Point) {
        const index = this.linePointIndexMap.get(linePointElement.id)?.index;
        if (index == -1) {
            // first time this point is added to metadata
            // get nodes for computing where to put the point in the list
            const node1 = this.diagramMetadata?.nodes.find((node) => node.svgId == edge.node1);
            const node2 = this.diagramMetadata?.nodes.find((node) => node.svgId == edge.node2);
            if (node1 && node2) {
                // insert the point in the list of points
                const linePoints = MetadataUtils.addPointToList(
                    edge.bendingPoints?.slice(),
                    new Point(node1.x, node1.y),
                    new Point(node2.x, node2.y),
                    position
                );
                edge.bendingPoints = linePoints.linePoints;
                this.linePointIndexMap.set(linePointElement.id, { edgeId: edge.svgId, index: linePoints.index });

                for (const [key, value] of this.linePointIndexMap) {
                    if (key !== linePointElement.id && value.edgeId == edge.svgId && value.index >= linePoints.index) {
                        value.index++;
                    }
                }
            }
        } else if (edge.bendingPoints) {
            // update line point
            edge.bendingPoints[index!] = { x: DiagramUtils.round(position.x), y: DiagramUtils.round(position.y) };
        } else {
            // it should not come here, anyway, add the new point
            edge.bendingPoints = [{ x: DiagramUtils.round(position.x), y: DiagramUtils.round(position.y) }];
        }
    }

    private updateEdgeMetadataWhenStraightening(edge: EdgeMetadata, linePointElement: SVGGraphicsElement) {
        const index = this.linePointIndexMap.get(linePointElement.id)?.index ?? -1;

        if (edge.bendingPoints) {
            for (const [key, value] of this.linePointIndexMap) {
                if (key !== linePointElement.id && value.edgeId == edge.svgId && value.index >= index) {
                    value.index--;
                }
            }
            // delete point
            edge.bendingPoints.splice(index, 1);
            if (edge.bendingPoints.length == 0) {
                edge.bendingPoints = undefined;
            }
        }
    }

    private redrawBentLine(linePoint: SVGGraphicsElement, lineOperation: LineOperation) {
        globalThis.getSelection()?.empty();
        this.initialPosition = SvgUtils.getPosition(linePoint);

        // get edge data
        const edgeId = linePoint.id ? this.linePointIndexMap.get(linePoint.id)?.edgeId : '-1';
        const edge: EdgeMetadata | undefined = this.diagramMetadata?.edges.find((edge) => edge.svgId == edgeId);
        if (!edge || (lineOperation == LineOperation.BEND && !edge.bendingPoints)) return;

        const edgeNode: SVGGraphicsElement | null = this.svgDiv.querySelector("[id='" + edgeId + "']");
        if (!edgeNode) return;

        // bend line
        // compute moved edge data: polyline points
        const halfEdges = this.getHalfEdges(edge, 0, 1);
        this.redrawBranchEdge(edge, halfEdges[0], halfEdges[1]);

        this.redrawBothVoltageLevelNodes(edge);

        if (edge.bendingPoints && lineOperation == LineOperation.BEND) {
            // move line point
            const index = this.linePointIndexMap.get(linePoint.id)?.index ?? 0;
            const position: Point = new Point(edge.bendingPoints[index].x, edge.bendingPoints[index].y);
            this.updateNodePosition(linePoint, position);
        } else {
            linePoint.remove();
            this.linePointIndexMap.delete(linePoint.id);
        }
    }

    private getHalfEdges(
        edge: EdgeMetadata,
        iEdge: number,
        groupedEdgesCount: number,
        point1?: Point,
        point2?: Point,
        initialPosition: Point | null = this.initialPosition
    ) {
        // Detect if the edge is linked to an invisible node (not in DOM)
        const invisibleSide = MetadataUtils.getInvisibleSide(edge);

        if (invisibleSide) {
            const visibleSide = invisibleSide == '1' ? '2' : '1';
            const halfEdgeElement = this.getHalfEdgeNode(edge.svgId, visibleSide);
            return HalfEdgeUtils.getHalfVisibleHalfEdges(
                SvgUtils.getPolylinePoints(halfEdgeElement),
                edge,
                visibleSide,
                groupedEdgesCount > 1,
                this.diagramMetadata,
                initialPosition,
                this.svgParameters
            );
        } else {
            return HalfEdgeUtils.getHalfEdges(
                edge,
                iEdge,
                groupedEdgesCount,
                this.diagramMetadata,
                this.svgParameters,
                point1,
                point2
            );
        }
    }

    private onStraightenEnd() {
        if (!this.straightenedElement) {
            return;
        }
        // Update metadata
        this.updateEdgeMetadata(this.straightenedElement, null, LineOperation.STRAIGHTEN);
        // straighten line
        this.redrawBentLine(this.straightenedElement, LineOperation.STRAIGHTEN);
        // call callback
        this.callBendLineCallback(this.straightenedElement, LineOperation.STRAIGHTEN);
        // reset data
        this.straightenedElement = null;
    }

    private callBendLineCallback(linePointElement: SVGGraphicsElement, lineOperation: LineOperation) {
        if (this.onBendLineCallback) {
            const edge: EdgeMetadata | undefined = this.diagramMetadata?.edges.find(
                (edge) => edge.svgId == this.linePointIndexMap.get(linePointElement.id)?.edgeId
            );
            if (edge) {
                const linePoints: Point[] | null = edge.bendingPoints
                    ? edge.bendingPoints.map((point) => new Point(point.x, point.y))
                    : null;
                this.onBendLineCallback(
                    edge.svgId,
                    edge.equipmentId,
                    MetadataUtils.getStringEdgeType(edge),
                    linePoints,
                    LineOperation[lineOperation]
                );
            }
        }
    }

    private showEdgePreviewPoints(edge: EdgeMetadata): void {
        if (!edge.svgId) return;

        const previewPoints = this.calculateEdgeSegmentMidpoints(edge);
        if (previewPoints.length === 0) return;

        let previewContainer = this.svgDraw?.node.querySelector('.nad-edge-preview-points');
        if (!previewContainer) {
            previewContainer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            previewContainer.classList.add('nad-edge-preview-points');
            this.svgDraw?.node.firstElementChild?.appendChild(previewContainer);
        }

        previewContainer.innerHTML = '';

        for (const [index, point] of previewPoints.entries()) {
            const previewPoint = SvgUtils.createLinePointElement(edge.svgId, point, index, true);
            previewContainer?.appendChild(previewPoint);
        }
    }

    private calculateEdgeSegmentMidpoints(edge: EdgeMetadata): Point[] {
        if (!edge.node1 || !edge.node2) return [];

        const halfEdges = this.getHalfEdges(edge, 0, 1);
        if (!halfEdges[0] || !halfEdges[1]) return [];

        const midpoints: Point[] = [];

        if (edge.bendingPoints && edge.bendingPoints.length > 0) {
            const previousPoint = halfEdges[0].edgePoints[0];

            midpoints.push(
                DiagramUtils.getMidPosition(previousPoint, new Point(edge.bendingPoints[0].x, edge.bendingPoints[0].y))
            );

            for (let i = 0; i < edge.bendingPoints.length - 1; i++) {
                const current = new Point(edge.bendingPoints[i].x, edge.bendingPoints[i].y);
                const next = new Point(edge.bendingPoints[i + 1].x, edge.bendingPoints[i + 1].y);
                midpoints.push(DiagramUtils.getMidPosition(current, next));
            }

            const lastPoint = new Point(edge.bendingPoints.at(-1)!.x, edge.bendingPoints.at(-1)!.y);
            midpoints.push(DiagramUtils.getMidPosition(lastPoint, halfEdges[1].edgePoints[0]));
        } else {
            midpoints.push(DiagramUtils.getMidPosition(halfEdges[0].edgePoints[0], halfEdges[1].edgePoints[0]));
        }

        return midpoints;
    }

    private hideEdgePreviewPoints(): void {
        const previewContainer = this.svgDraw?.node.querySelector('.nad-edge-preview-points');
        if (previewContainer) {
            previewContainer.remove();
        }
    }

    public syncViewBoxWith(others: NetworkAreaDiagramViewer | NetworkAreaDiagramViewer[]) {
        const viewers = Array.isArray(others) ? others : [others];
        const sync = () => {
            const viewBox = this.getViewBox();
            if (!viewBox) {
                return;
            }
            for (const other of viewers) {
                const otherViewBox = other.getViewBox();
                if (
                    otherViewBox &&
                    (viewBox.x !== otherViewBox.x ||
                        viewBox.y !== otherViewBox.y ||
                        viewBox.width !== otherViewBox.width ||
                        viewBox.height !== otherViewBox.height)
                ) {
                    other.setViewBox(viewBox);
                }
            }
        };

        const svgElement = this.svgDraw?.node;
        if (svgElement) {
            const observer = new MutationObserver(sync);
            observer.observe(svgElement, { attributes: true, attributeFilter: ['viewBox'] });
        }
    }
}
