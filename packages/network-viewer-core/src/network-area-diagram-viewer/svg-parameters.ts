/**
 * Copyright (c) 2024, RTE (http://www.rte-france.com)
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { SvgParametersMetadata } from './diagram-metadata';
import { degToRad } from './diagram-utils';

export enum EdgeInfoEnum {
    ACTIVE_POWER,
    REACTIVE_POWER,
    CURRENT,
    NAME,
    PERMANENT_LIMIT_PERCENTAGE,
}

const EdgeInfoEnumMapping: { [key: string]: EdgeInfoEnum } = {
    ActivePower: EdgeInfoEnum.ACTIVE_POWER,
    ReactivePower: EdgeInfoEnum.REACTIVE_POWER,
    Current: EdgeInfoEnum.CURRENT,
    Name: EdgeInfoEnum.NAME,
    PermanentLimitPercentage: EdgeInfoEnum.PERMANENT_LIMIT_PERCENTAGE,
};

type DiagramPadding = {
    left: number;
    top: number;
    right: number;
    bottom: number;
};

export enum CssLocationEnum {
    INSERTED_IN_SVG,
    EXTERNAL_IMPORTED,
    EXTERNAL_NO_IMPORT,
}

const CssLocationEnumMapping: { [key: string]: CssLocationEnum } = {
    INSERTED_IN_SVG: CssLocationEnum.INSERTED_IN_SVG,
    EXTERNAL_IMPORTED: CssLocationEnum.EXTERNAL_IMPORTED,
    EXTERNAL_NO_IMPORT: CssLocationEnum.EXTERNAL_NO_IMPORT,
};

export enum SizeConstraintEnum {
    NONE,
    FIXED_SCALE,
    FIXED_WIDTH,
    FIXED_HEIGHT,
}

const SizeConstraintEnumMapping: { [key: string]: SizeConstraintEnum } = {
    NONE: SizeConstraintEnum.NONE,
    FIXED_SCALE: SizeConstraintEnum.FIXED_SCALE,
    FIXED_WIDTH: SizeConstraintEnum.FIXED_WIDTH,
    FIXED_HEIGHT: SizeConstraintEnum.FIXED_HEIGHT,
};

export class SvgParameters {
    static readonly VOLTAGE_LEVEL_CIRCLE_RADIUS_DEFAULT = 30;
    static readonly INTER_ANNULUS_SPACE_DEFAULT = 5;
    static readonly TRANSFORMER_CIRCLE_RADIUS_DEFAULT = 20;
    static readonly EDGES_FORK_APERTURE_DEFAULT = 60;
    static readonly EDGES_FORK_LENGTH_DEFAULT = 80;
    static readonly ARROW_SHIFT_DEFAULT = 30;
    static readonly ARROW_LABEL_SHIFT_DEFAULT = 19;
    static readonly CONVERTER_STATION_WIDTH_DEFAULT = 70;
    static readonly NODE_HOLLOW_WIDTH_DEFAULT = 15;
    static readonly UNKNOWN_BUS_NODE_EXTRA_RADIUS_DEFAULT = 10;
    static readonly FICTITIOUS_VOLTAGE_LEVEL_CIRCLE_RADIUS_DEFAULT = 15;
    static readonly EDGE_INFO_DISPLAYED_DEFAULT = EdgeInfoEnum.ACTIVE_POWER;
    static readonly POWER_VALUE_PRECISION_RADIUS_DEFAULT = 0;
    static readonly CURRENT_VALUE_PRECISION_DEFAULT = 0;
    static readonly ANGLE_VALUE_PRECISION_DEFAULT = 1;
    static readonly VOLTAGE_VALUE_PRECISION_DEFAULT = 1;
    static readonly PERCENTAGE_VALUE_PRECISION_DEFAULT = 0;
    static readonly DIAGRAM_PADDING_LEFT_DEFAULT = 200;
    static readonly DIAGRAM_PADDING_TOP_DEFAULT = 200;
    static readonly DIAGRAM_PADDING_RIGHT_DEFAULT = 200;
    static readonly DIAGRAM_PADDING_BOTTON_DEFAULT = 200;
    static readonly CSS_LOCATION_DEFAULT = CssLocationEnum.EXTERNAL_NO_IMPORT;
    static readonly ARROW_PATH_IN_DEFAULT = 'M-10 -10 H10 L0 10z';
    static readonly ARROW_PATH_OUT_DEFAULT = 'M-10 10 H10 L0 -10z';
    static readonly DOUBLE_ARROW_SHIFT_FACTOR_ARROWS_DEFAULT = 1.5;
    static readonly DOUBLE_ARROW_SHIFT_FACTOR_TEXT_DEFAULT = 1.8;
    static readonly LOOP_EDGE_APERTURE_DEFAULT = 60;
    static readonly LOOP_DISTANCE_DEFAULT = 120;
    static readonly LOOP_CONTROL_DISTANCE_DEFAULT = 40;
    static readonly SIZE_CONSTRAINT_DEFAULT = SizeConstraintEnum.FIXED_SCALE;
    static readonly FIXED_WIDTH_DEFAULT = -1;
    static readonly FIXED_HEIGHT_DEFAULT = -1;
    static readonly FIXED_SCALE_DEFAULT = 0.2;
    static readonly SVG_WIDTH_AND_HEIGHT_ADDED_DEFAULT = false;
    static readonly INJECTION_EDGE_LENGTH_DEFAULT = 145;
    static readonly INJECTION_APERTURE_DEFAULT = 10;
    static readonly INJECTION_CIRCLE_RADIUS_DEFAULT = 25;

    svgParametersMetadata: SvgParametersMetadata | undefined;

    constructor(svgParametersMetadata: SvgParametersMetadata | undefined) {
        this.svgParametersMetadata = svgParametersMetadata;
    }

    public getVoltageLevelCircleRadius(): number {
        return (
            this.svgParametersMetadata?.voltageLevelCircleRadius ?? SvgParameters.VOLTAGE_LEVEL_CIRCLE_RADIUS_DEFAULT
        );
    }

    public getInterAnnulusSpace(): number {
        return this.svgParametersMetadata?.interAnnulusSpace ?? SvgParameters.INTER_ANNULUS_SPACE_DEFAULT;
    }

    public getTransformerCircleRadius(): number {
        return this.svgParametersMetadata?.transformerCircleRadius ?? SvgParameters.TRANSFORMER_CIRCLE_RADIUS_DEFAULT;
    }

    public getEdgesForkAperture(): number {
        return degToRad(this.svgParametersMetadata?.edgesForkAperture ?? SvgParameters.EDGES_FORK_APERTURE_DEFAULT);
    }

    public getEdgesForkLength(): number {
        return this.svgParametersMetadata?.edgesForkLength ?? SvgParameters.EDGES_FORK_LENGTH_DEFAULT;
    }

    public getArrowShift(): number {
        return this.svgParametersMetadata?.arrowShift ?? SvgParameters.ARROW_SHIFT_DEFAULT;
    }

    public getArrowLabelShift(): number {
        return this.svgParametersMetadata?.arrowLabelShift ?? SvgParameters.ARROW_LABEL_SHIFT_DEFAULT;
    }

    public getArrowPathIn(): string {
        return this.svgParametersMetadata?.arrowPathIn ?? SvgParameters.ARROW_PATH_IN_DEFAULT;
    }

    public getArrowPathOut(): string {
        return this.svgParametersMetadata?.arrowPathOut ?? SvgParameters.ARROW_PATH_OUT_DEFAULT;
    }

    public getConverterStationWidth(): number {
        return this.svgParametersMetadata?.converterStationWidth ?? SvgParameters.CONVERTER_STATION_WIDTH_DEFAULT;
    }

    public getNodeHollowWidth(): number {
        return this.svgParametersMetadata?.nodeHollowWidth ?? SvgParameters.NODE_HOLLOW_WIDTH_DEFAULT;
    }

    public getUnknownBusNodeExtraRadius(): number {
        return (
            this.svgParametersMetadata?.unknownBusNodeExtraRadius ?? SvgParameters.UNKNOWN_BUS_NODE_EXTRA_RADIUS_DEFAULT
        );
    }

    public getFictitiousVoltageLevelCircleRadius(): number {
        return (
            this.svgParametersMetadata?.fictitiousVoltageLevelCircleRadius ??
            SvgParameters.FICTITIOUS_VOLTAGE_LEVEL_CIRCLE_RADIUS_DEFAULT
        );
    }

    public getEdgeInfoDisplayed(edgeInfoType: string | undefined): EdgeInfoEnum {
        return edgeInfoType ? EdgeInfoEnumMapping[edgeInfoType] : SvgParameters.EDGE_INFO_DISPLAYED_DEFAULT;
    }

    public getPowerValuePrecision(): number {
        return this.svgParametersMetadata?.powerValuePrecision ?? SvgParameters.POWER_VALUE_PRECISION_RADIUS_DEFAULT;
    }

    public getCurrentValuePrecision(): number {
        return this.svgParametersMetadata?.currentValuePrecision ?? SvgParameters.CURRENT_VALUE_PRECISION_DEFAULT;
    }

    public getAngleValuePrecision(): number {
        return this.svgParametersMetadata?.angleValuePrecision ?? SvgParameters.ANGLE_VALUE_PRECISION_DEFAULT;
    }

    public getVoltageValuePrecision(): number {
        return this.svgParametersMetadata?.voltageValuePrecision ?? SvgParameters.VOLTAGE_VALUE_PRECISION_DEFAULT;
    }

    public getPercentageValuePrecision(): number {
        return this.svgParametersMetadata?.percentageValuePrecision ?? SvgParameters.PERCENTAGE_VALUE_PRECISION_DEFAULT;
    }

    public getDiagramPadding(): DiagramPadding {
        return {
            left: this.svgParametersMetadata?.diagramPadding?.left ?? SvgParameters.DIAGRAM_PADDING_LEFT_DEFAULT,
            top: this.svgParametersMetadata?.diagramPadding?.top ?? SvgParameters.DIAGRAM_PADDING_TOP_DEFAULT,
            right: this.svgParametersMetadata?.diagramPadding?.right ?? SvgParameters.DIAGRAM_PADDING_RIGHT_DEFAULT,
            bottom: this.svgParametersMetadata?.diagramPadding?.bottom ?? SvgParameters.DIAGRAM_PADDING_BOTTON_DEFAULT,
        };
    }

    public getCssLocation(): CssLocationEnum {
        return this.svgParametersMetadata?.cssLocation
            ? CssLocationEnumMapping[this.svgParametersMetadata?.cssLocation]
            : SvgParameters.CSS_LOCATION_DEFAULT;
    }

    public getDoubleArrowShiftFactorArrows(): number {
        return (
            this.svgParametersMetadata?.doubleArrowShiftFactorArrows ??
            SvgParameters.DOUBLE_ARROW_SHIFT_FACTOR_ARROWS_DEFAULT
        );
    }

    public getDoubleArrowShiftFactorText(): number {
        return (
            this.svgParametersMetadata?.doubleArrowShiftFactorText ??
            SvgParameters.DOUBLE_ARROW_SHIFT_FACTOR_TEXT_DEFAULT
        );
    }

    public getLoopEdgesAperture(): number {
        return this.svgParametersMetadata?.loopEdgesAperture ?? SvgParameters.LOOP_EDGE_APERTURE_DEFAULT;
    }

    public getLoopDistance(): number {
        return this.svgParametersMetadata?.loopDistance ?? SvgParameters.LOOP_DISTANCE_DEFAULT;
    }

    public getLoopControlDistance(): number {
        return this.svgParametersMetadata?.loopControlDistance ?? SvgParameters.LOOP_CONTROL_DISTANCE_DEFAULT;
    }

    public getSizeConstraint(): SizeConstraintEnum {
        return this.svgParametersMetadata?.sizeConstraint
            ? SizeConstraintEnumMapping[this.svgParametersMetadata?.sizeConstraint]
            : SvgParameters.SIZE_CONSTRAINT_DEFAULT;
    }

    public getFixedWidth(): number {
        return this.svgParametersMetadata?.fixedWidth ?? SvgParameters.FIXED_WIDTH_DEFAULT;
    }

    public getFixedHeight(): number {
        return this.svgParametersMetadata?.fixedHeight ?? SvgParameters.FIXED_HEIGHT_DEFAULT;
    }

    public getFixedScale(): number {
        return this.svgParametersMetadata?.fixedScale ?? SvgParameters.FIXED_SCALE_DEFAULT;
    }

    public getSvgWidthAndHeightAdded(): boolean {
        return this.svgParametersMetadata?.svgWidthAndHeightAdded ?? SvgParameters.SVG_WIDTH_AND_HEIGHT_ADDED_DEFAULT;
    }

    public getInjectionEdgeLength(): number {
        return this.svgParametersMetadata?.injectionEdgeLength ?? SvgParameters.INJECTION_EDGE_LENGTH_DEFAULT;
    }

    public getInjectionAperture(): number {
        return this.svgParametersMetadata?.injectionAperture ?? SvgParameters.INJECTION_APERTURE_DEFAULT;
    }

    public getInjectionCircleRadius(): number {
        return this.svgParametersMetadata?.injectionCircleRadius ?? SvgParameters.INJECTION_CIRCLE_RADIUS_DEFAULT;
    }
}
