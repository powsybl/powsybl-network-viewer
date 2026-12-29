/**
 * Copyright (c) 2025, RTE (http://www.rte-france.com)
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { ViewBoxLike, Point } from '@svgdotjs/svg.js';
import { LibraryComponent } from '../common/library-component';

export type MovedNode = {
    equipmentId: string;
    nodeId: string;
    x: number;
    y: number;
    xOrig: number;
    yOrig: number;
};

export type OnMoveNodesCallbackType = (movedNodes: MovedNode[]) => void;

export type OnMoveTextNodeCallbackType = (
    equipmentId: string,
    vlNodeId: string,
    textNodeId: string,
    shiftX: number,
    shiftY: number,
    shiftXOrig: number,
    shiftYOrig: number,
    connectionShiftX: number,
    connectionShiftY: number,
    connectionShiftXOrig: number,
    connectionShiftYOrig: number
) => void;

export type OnClickNodeCallbackType = (equipmentId: string, nodeId: string, mousePosition: Point) => void;

export type SelectedNode = {
    equipmentId: string;
    nodeId: string;
};

export type OnSelectionChangeCallbackType = (selectedNodes: SelectedNode[]) => void;

export type OnPolygonSelectionModeCallbackType = (isActive: boolean) => void;

export type OnToggleNadHoverCallbackType = (
    hovered: boolean,
    mousePosition: Point | null,
    equipmentId: string,
    equipmentType: string
) => void;

export type OnRightClickCallbackType = (
    svgId: string,
    equipmentId: string,
    equipmentType: string,
    mousePosition: Point
) => void;

export type OnBendLineCallbackType = (
    svgId: string,
    equipmentId: string,
    equipmentType: string,
    linePoints: Point[] | null,
    lineOperation: string
) => void;

export interface AdaptiveTextZoomOptions {
    // Whether adaptive zoom is enabled.
    enabled?: boolean;

    // Threshold for the adaptive zoom (legends, edge infos and text nodes wholesale removal).
    threshold?: number;

    // Threshold for edge side labels (edgeInfo1 / edgeInfo2).
    edgeSideLabelThreshold?: number;

    // Threshold for edge middle labels (edgeInfoMiddle).
    edgeMiddleLabelThreshold?: number;

    // Threshold for the edge middle arrow (edgeInfoMiddle arrow only).
    edgeMiddleArrowThreshold?: number;
}

export interface NadViewerParametersOptions {
    // The minimum width of the viewer.
    minWidth?: number;

    // The minimum height of the viewer.
    minHeight?: number;

    // The maximum width of the viewer.
    maxWidth?: number;

    // The maximum height of the viewer.
    maxHeight?: number;

    // Whether dragging interaction on node or label is enabled.
    enableDragInteraction?: boolean;

    // Whether several voltage level nodes can be selected, with Ctrl+click or a selection polygon, and moved together.
    enableMultiSelection?: boolean;

    // Whether level-of-detail rendering is enabled based on zoom level.
    enableLevelOfDetail?: boolean;

    // Array of zoom levels used to determine level-of-detail rendering by applying corresponding
    // css class 'nad-zoom-{level}' to 'svg' element. If null, default zoom levels are used.
    zoomLevels?: number[];

    // Whether to add zoom control buttons (zoom in, zoom out, zoom to fit) to the viewer.
    addButtons?: boolean;

    // Callback function triggered when nodes are moved: the dragged node, or all the selected nodes when a selected node
    // is dragged, with their boundary nodes and the three windings transformers whose voltage levels all move.
    onMoveNodesCallback?: OnMoveNodesCallbackType | null;

    // Callback function triggered when a text node is moved.
    onMoveTextNodeCallback?: OnMoveTextNodeCallbackType | null;

    // Callback function triggered when a node is clicked.
    onClickNodeCallback?: OnClickNodeCallbackType | null;

    // Callback function triggered when the multi-selection changes, with the selected nodes.
    onSelectionChangeCallback?: OnSelectionChangeCallbackType | null;

    // Callback function triggered when the selection polygon mode starts or stops.
    onPolygonSelectionModeCallback?: OnPolygonSelectionModeCallbackType | null;

    // Callback function triggered when hovering over a node or edge.
    onToggleHoverCallback?: OnToggleNadHoverCallbackType | null;

    // Callback function triggered when right-clicking on a node or edge.
    onRightClickCallback?: OnRightClickCallbackType | null;

    // Callback function triggered when bending line.
    onBendLineCallback?: OnBendLineCallbackType | null;

    // View box to use in the network area diagram initialization.
    initialViewBox?: ViewBoxLike;

    // Size in pixel of the margin that is added to hoverable objects to help the user stay over them.
    hoverPositionPrecision?: number | null;

    // Adaptive zoom options, to improve the performances of the viewer with large networks.
    // If enabled, and the viewbox's zoom level is above the threshold, edge infos and legends are removed
    // from the SVG, to speed-up panning and zooming.
    // When the zoom level is below the threshold, edge infos and legends for the NAD elements that are
    // inside the viewbox are created in the SVG, on the fly, from the NAD metadata.
    adaptiveTextZoom?: AdaptiveTextZoomOptions;

    // Custom component library to use instead of the default one.
    // If not provided, the default library is used.
    componentLibrary?: LibraryComponent[];

    // Resolver that maps an SVG filename to its URL, for use with a custom component library.
    // If not provided, the default library SVG files are used.
    svgUrlResolver?: (fileName: string) => string;
}

export class NadViewerParameters {
    static readonly MIN_WIDTH_DEFAULT = 500;
    static readonly MIN_HEIGHT_DEFAULT = 600;
    static readonly MAX_WIDTH_DEFAULT = 1000;
    static readonly MAX_HEIGHT_DEFAULT = 1200;
    static readonly ENABLE_DRAG_INTERACTION_DEFAULT = false;
    static readonly ENABLE_MULTI_SELECTION_DEFAULT = false;
    static readonly ENABLE_LEVEL_OF_DETAIL_DEFAULT = false;
    static readonly ZOOM_LEVELS_DEFAULT = [0, 1000, 2200, 2500, 3000, 4000, 9000, 12000, 20000];
    static readonly ADD_BUTTONS_DEFAULT = false;
    static readonly HOVER_POSITION_PRECISION_DEFAULT = 10;
    static readonly ENABLE_ADAPTIVE_ZOOM_DEFAULT = false;
    static readonly THRESHOLD_ADAPTIVE_ZOOM_DEFAULT = 3000;

    nadViewerParametersOptions: NadViewerParametersOptions | undefined;

    constructor(nadViewerParametersOptions: NadViewerParametersOptions | undefined) {
        this.nadViewerParametersOptions = nadViewerParametersOptions;
    }

    public getMinWidth(): number {
        return this.nadViewerParametersOptions?.minWidth ?? NadViewerParameters.MIN_WIDTH_DEFAULT;
    }
    public getMinHeight(): number {
        return this.nadViewerParametersOptions?.minHeight ?? NadViewerParameters.MIN_HEIGHT_DEFAULT;
    }
    public getMaxWidth(): number {
        return this.nadViewerParametersOptions?.maxWidth ?? NadViewerParameters.MAX_WIDTH_DEFAULT;
    }
    public getMaxHeight(): number {
        return this.nadViewerParametersOptions?.maxHeight ?? NadViewerParameters.MAX_HEIGHT_DEFAULT;
    }
    public getEnableDragInteraction(): boolean {
        return (
            this.nadViewerParametersOptions?.enableDragInteraction ??
            NadViewerParameters.ENABLE_DRAG_INTERACTION_DEFAULT
        );
    }
    public getEnableMultiSelection(): boolean {
        return (
            this.nadViewerParametersOptions?.enableMultiSelection ?? NadViewerParameters.ENABLE_MULTI_SELECTION_DEFAULT
        );
    }
    public getEnableLevelOfDetail(): boolean {
        return (
            this.nadViewerParametersOptions?.enableLevelOfDetail ?? NadViewerParameters.ENABLE_LEVEL_OF_DETAIL_DEFAULT
        );
    }
    public getZoomLevels(): number[] {
        return this.nadViewerParametersOptions?.zoomLevels ?? NadViewerParameters.ZOOM_LEVELS_DEFAULT;
    }
    public getAddButtons(): boolean {
        return this.nadViewerParametersOptions?.addButtons ?? NadViewerParameters.ADD_BUTTONS_DEFAULT;
    }
    public getOnMoveNodesCallback(): OnMoveNodesCallbackType | null {
        return this.nadViewerParametersOptions?.onMoveNodesCallback ?? null;
    }
    public getOnMoveTextNodeCallback(): OnMoveTextNodeCallbackType | null {
        return this.nadViewerParametersOptions?.onMoveTextNodeCallback ?? null;
    }
    public getOnClickNodeCallback(): OnClickNodeCallbackType | null {
        return this.nadViewerParametersOptions?.onClickNodeCallback ?? null;
    }
    public getOnSelectionChangeCallback(): OnSelectionChangeCallbackType | null {
        return this.nadViewerParametersOptions?.onSelectionChangeCallback ?? null;
    }
    public getOnPolygonSelectionModeCallback(): OnPolygonSelectionModeCallbackType | null {
        return this.nadViewerParametersOptions?.onPolygonSelectionModeCallback ?? null;
    }
    public getOnToggleHoverCallback(): OnToggleNadHoverCallbackType | null {
        return this.nadViewerParametersOptions?.onToggleHoverCallback ?? null;
    }
    public getOnRightClickCallback(): OnRightClickCallbackType | null {
        return this.nadViewerParametersOptions?.onRightClickCallback ?? null;
    }
    public getOnBendingLineCallback(): OnBendLineCallbackType | null {
        return this.nadViewerParametersOptions?.onBendLineCallback ?? null;
    }
    public getInitialViewBox(): ViewBoxLike | undefined {
        return this.nadViewerParametersOptions?.initialViewBox;
    }
    public getHoverPositionPrecision(): number {
        return (
            this.nadViewerParametersOptions?.hoverPositionPrecision ??
            NadViewerParameters.HOVER_POSITION_PRECISION_DEFAULT
        );
    }

    public getAdaptiveTextZoom(): Required<AdaptiveTextZoomOptions> {
        const adaptiveTextZoom = this.nadViewerParametersOptions?.adaptiveTextZoom;
        const threshold = adaptiveTextZoom?.threshold ?? NadViewerParameters.THRESHOLD_ADAPTIVE_ZOOM_DEFAULT;
        return {
            enabled: adaptiveTextZoom?.enabled ?? NadViewerParameters.ENABLE_ADAPTIVE_ZOOM_DEFAULT,
            threshold,
            edgeSideLabelThreshold: adaptiveTextZoom?.edgeSideLabelThreshold ?? threshold,
            edgeMiddleLabelThreshold: adaptiveTextZoom?.edgeMiddleLabelThreshold ?? threshold,
            edgeMiddleArrowThreshold: adaptiveTextZoom?.edgeMiddleArrowThreshold ?? threshold,
        };
    }

    public getComponentLibrary(): LibraryComponent[] | undefined {
        return this.nadViewerParametersOptions?.componentLibrary;
    }

    public getSvgUrlResolver(): ((fileName: string) => string) | undefined {
        return this.nadViewerParametersOptions?.svgUrlResolver;
    }
}
