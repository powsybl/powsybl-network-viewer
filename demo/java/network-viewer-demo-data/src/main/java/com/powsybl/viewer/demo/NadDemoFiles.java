/*
 * Copyright (c) 2026, RTE (http://www.rte-france.com)
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 * SPDX-License-Identifier: MPL-2.0
 */
package com.powsybl.viewer.demo;

import com.powsybl.computation.local.LocalComputationManager;
import com.powsybl.diagram.test.Networks;
import com.powsybl.ieeecdf.converter.IeeeCdfNetworkFactory;
import com.powsybl.iidm.network.Battery;
import com.powsybl.iidm.network.ImportConfig;
import com.powsybl.iidm.network.Line;
import com.powsybl.iidm.network.Load;
import com.powsybl.iidm.network.LoadType;
import com.powsybl.iidm.network.Network;
import com.powsybl.iidm.network.ShuntCompensator;
import com.powsybl.iidm.network.Substation;
import com.powsybl.iidm.network.SwitchKind;
import com.powsybl.iidm.network.Terminal;
import com.powsybl.iidm.network.ThreeWindingsTransformerAdder;
import com.powsybl.iidm.network.TopologyKind;
import com.powsybl.iidm.network.TwoSides;
import com.powsybl.iidm.network.VoltageLevel;
import com.powsybl.iidm.network.test.EurostagTutorialExample1Factory;
import com.powsybl.iidm.network.test.FourSubstationsNodeBreakerFactory;
import com.powsybl.iidm.network.test.ScadaNetworkFactory;
import com.powsybl.loadflow.LoadFlow;
import com.powsybl.nad.NadParameters;
import com.powsybl.nad.NetworkAreaDiagram;
import com.powsybl.nad.build.iidm.VoltageLevelFilter;
import com.powsybl.nad.layout.BasicForceLayoutFactory;
import com.powsybl.nad.model.BranchEdge;
import com.powsybl.nad.model.ThreeWtEdge;
import com.powsybl.nad.svg.CustomLabelProvider;
import com.powsybl.nad.svg.CustomStyleProvider;
import com.powsybl.nad.svg.EdgeInfo;
import com.powsybl.nad.svg.EdgeInfoEnum;
import com.powsybl.nad.svg.EdgeInfoParameters;
import com.powsybl.nad.svg.LabelProvider;
import com.powsybl.nad.svg.LabelProviderParameters;
import com.powsybl.nad.svg.StyleProvider;
import com.powsybl.nad.svg.SvgParameters;
import com.powsybl.nad.svg.VoltageLevelLegend;
import com.powsybl.nad.svg.iidm.DefaultLabelProvider;

import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Properties;

/**
 * @author Nicolas Rol {@literal <nicolas.rol at rte-france.com>}
 */
public final class NadDemoFiles {

    private NadDemoFiles() {
        /* This utility class should not be instantiated */
    }

    public static void drawCase1354Pegase(Path demoResourcesDirectory) {
        Properties properties = new Properties();
        properties.put("matpower.import.ignore-base-voltage", "false");

        Network network = Network.read("case1354pegase.mat",
            DemoFilesGenerator.class.getResourceAsStream("/case1354pegase.mat"),
            LocalComputationManager.getDefault(), new ImportConfig(), properties);

        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("case1354pegase.svg"),
            getNadParametersWithSvgWidthAndHeightAdded(),
            VoltageLevelFilter.NO_FILTER);
    }

    public static void drawEurostag(Path demoResourcesDirectory) {
        Network network = EurostagTutorialExample1Factory.create();
        Line lineToDuplicateAndInvert = network.getLine("NHV1_NHV2_2");
        Terminal terminal1 = lineToDuplicateAndInvert.getTerminal(TwoSides.ONE);
        Terminal terminal2 = lineToDuplicateAndInvert.getTerminal(TwoSides.TWO);
        String bus1 = terminal1.getBusBreakerView().getBus().getId();
        String bus2 = terminal2.getBusBreakerView().getBus().getId();
        network.newLine(lineToDuplicateAndInvert).setId("NHV1_NHV2_3")
            .setVoltageLevel1(terminal2.getVoltageLevel().getId())
            .setVoltageLevel2(terminal1.getVoltageLevel().getId())
            .setBus1(bus2)
            .setBus2(bus1)
            .add();
        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("nad-eurostag-tutorial-example1.svg"),
            getNadParametersWithDefaultLabelProviderFilled(),
            VoltageLevelFilter.NO_FILTER);
    }

    public static void draw9ZeroImpedance(Path demoResourcesDirectory) {
        Network network = IeeeCdfNetworkFactory.create9zeroimpedance();
        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("nad-ieee9-zeroimpedance-cdf.svg"),
            getNadParametersWithDefaultLabelProviderFilled(),
            VoltageLevelFilter.createVoltageLevelDepthFilter(network, "VL3", 1));
    }

    public static void draw9ZeroImpedanceMiddleArrow(Path demoResources) {
        Network network = IeeeCdfNetworkFactory.create9zeroimpedance();
        LoadFlow.run(network);
        EdgeInfoParameters edgeInfoParameters = new EdgeInfoParameters(
                EdgeInfoEnum.ACTIVE_POWER,
                EdgeInfoEnum.NAME,
                EdgeInfoEnum.CURRENT,
                EdgeInfoEnum.EMPTY);
        NetworkAreaDiagram.draw(network, demoResources.resolve("nad-ieee9-zeroimpedance-cdf-middle-arrow.svg"),
                getNadParametersWithDefaultLabelProviderFilled(edgeInfoParameters),
                VoltageLevelFilter.createVoltageLevelDepthFilter(network, "VL2", 1));
    }

    public static void draw9ZeroImpedanceLimitPercentage(Path demoResources) {
        Network network = IeeeCdfNetworkFactory.create9zeroimpedance();
        LoadFlow.run(network);
        Line line = network.getLine("L9-8-0");
        line.getTerminal1().setP(800).setQ(400.0);
        line.getTerminal2().setP(810).setQ(410.0);
        line.getOrCreateSelectedOperationalLimitsGroup1().newCurrentLimits()
                .setPermanentLimit(2000.0)
                .beginTemporaryLimit()
                .setName("20'")
                .setValue(2100)
                .setAcceptableDuration(20 * 60)
                .endTemporaryLimit()
                .beginTemporaryLimit()
                .setName("10'")
                .setValue(2200.0)
                .setAcceptableDuration(10 * 60)
                .endTemporaryLimit()
                .add();
        line.getOrCreateSelectedOperationalLimitsGroup2().newCurrentLimits()
                .setPermanentLimit(2000.0)
                .beginTemporaryLimit()
                .setName("20'")
                .setValue(2100)
                .setAcceptableDuration(20 * 60)
                .endTemporaryLimit()
                .beginTemporaryLimit()
                .setName("10'")
                .setValue(2400.0)
                .setAcceptableDuration(10 * 60)
                .endTemporaryLimit()
                .add();

        EdgeInfoParameters edgeInfoParameters = new EdgeInfoParameters(
                EdgeInfoEnum.ACTIVE_POWER,
                EdgeInfoEnum.NAME,
                EdgeInfoEnum.VALUE_PERMANENT_LIMIT_PERCENTAGE,
                EdgeInfoEnum.EMPTY);

        NetworkAreaDiagram.draw(network, demoResources.resolve("nad-ieee9-zeroimpedance-cdf-limit-percentage.svg"),
                getNadParametersWithDefaultLabelProviderFilled(edgeInfoParameters),
                VoltageLevelFilter.createVoltageLevelDepthFilter(network, "VL2", 1));

    }

    public static void drawScada(Path demoResourcesDirectory) {
        Network network = ScadaNetworkFactory.create();
        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("nad-scada.svg"),
            getNadParametersWithDefaultLabelProviderFilled(),
            VoltageLevelFilter.NO_FILTER);
    }

    public static void drawFourSubstations(Path demoResourcesDirectory) {
        Network network = FourSubstationsNodeBreakerFactory.create();
        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("nad-four-substations.svg"),
            getNadParametersWithSizeAdded(),
            VoltageLevelFilter.NO_FILTER);
    }

    public static void drawFourSubstationsWithMultipleLabels(Path demoResourcesDirectory) {
        Network network = FourSubstationsNodeBreakerFactory.create();
        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("nad-four-substations-multiple-labels.svg"),
            getNadParametersWithDefaultLabelProviderFilledAndMultipleLabels(),
            VoltageLevelFilter.NO_FILTER);
    }

    public static void draw14Solved(Path demoResourcesDirectory) {
        Network network = IeeeCdfNetworkFactory.create14Solved();
        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("nad-ieee14cdf-solved.svg"),
            getNadParametersWithDefaultLabelProvider(),
            VoltageLevelFilter.NO_FILTER);
    }

    public static void drawVL9006(Path demoResourcesDirectory) {
        Network n6 = IeeeCdfNetworkFactory.create300();
        LoadFlow.run(n6);
        NetworkAreaDiagram.draw(n6, demoResourcesDirectory.resolve("nad-ieee300cdf-VL9006.svg"),
            getNadParametersWithInjectionsAdded(),
            VoltageLevelFilter.createVoltageLevelDepthFilter(n6, "VL9006", 1));
    }

    private static NadParameters getNadParametersWithSvgWidthAndHeightAdded() {
        SvgParameters svgParameters = new SvgParameters()
            .setCssLocation(SvgParameters.CssLocation.EXTERNAL_NO_IMPORT)
            .setSvgWidthAndHeightAdded(true);
        return new NadParameters()
            .setSvgParameters(svgParameters)
            .setLayoutFactory(new BasicForceLayoutFactory());
    }

    private static NadParameters getNadParametersWithDefaultLabelProviderFilled() {
        EdgeInfoParameters edgeInfoParameters = new EdgeInfoParameters(
                EdgeInfoEnum.ACTIVE_POWER,
                EdgeInfoEnum.NAME,
                EdgeInfoEnum.EMPTY,
                EdgeInfoEnum.EMPTY);
        return getNadParametersWithDefaultLabelProviderFilled(edgeInfoParameters);
    }

    private static NadParameters getNadParametersWithDefaultLabelProviderFilled(EdgeInfoParameters edgeInfoParameters) {
        SvgParameters svgParameters = new SvgParameters()
                .setCssLocation(SvgParameters.CssLocation.EXTERNAL_NO_IMPORT);
        LabelProviderParameters parameters = new LabelProviderParameters();
        parameters.setEdgeInfoParameters(edgeInfoParameters);
        return new NadParameters()
                .setSvgParameters(svgParameters)
                .setLayoutFactory(new BasicForceLayoutFactory())
                .setLabelProviderFactory((n, s) ->
                        new DefaultLabelProvider(n, s.createValueFormatter(), parameters));
    }

    private static NadParameters getNadParametersWithDefaultLabelProviderFilledDoubleArrow(EdgeInfoParameters edgeInfoParameters) {
        SvgParameters svgParameters = new SvgParameters()
            .setCssLocation(SvgParameters.CssLocation.EXTERNAL_NO_IMPORT);
        LabelProviderParameters parameters = new LabelProviderParameters();
        parameters.setEdgeInfoParameters(edgeInfoParameters)
            .setDoubleArrowsDisplayed(true);
        return new NadParameters()
            .setSvgParameters(svgParameters)
            .setLayoutFactory(new BasicForceLayoutFactory())
            .setLabelProviderFactory((n, s) ->
                new DefaultLabelProvider(n, s.createValueFormatter(), parameters));
    }

    private static NadParameters getNadParametersWithDefaultLabelProviderFilledAndMultipleLabels() {
        EdgeInfoParameters edgeInfoParameters = new EdgeInfoParameters(
                EdgeInfoEnum.ACTIVE_POWER,
                EdgeInfoEnum.NAME,
                EdgeInfoEnum.CURRENT,
                EdgeInfoEnum.REACTIVE_POWER);
        return getNadParametersWithDefaultLabelProviderFilledDoubleArrow(edgeInfoParameters);
    }

    private static NadParameters getNadParametersWithDefaultLabelProvider() {
        SvgParameters svgParameters = new SvgParameters()
            .setCssLocation(SvgParameters.CssLocation.EXTERNAL_NO_IMPORT);
        return new NadParameters()
            .setSvgParameters(svgParameters)
            .setLayoutFactory(new BasicForceLayoutFactory())
            .setLabelProviderFactory(DefaultLabelProvider::new);
    }

    private static NadParameters getNadParametersWithSizeAdded() {
        SvgParameters svgParameters = new SvgParameters()
            .setCssLocation(SvgParameters.CssLocation.EXTERNAL_NO_IMPORT)
            .setSvgWidthAndHeightAdded(true)
            .setFixedHeight(600);
        return new NadParameters()
            .setSvgParameters(svgParameters)
            .setLayoutFactory(new BasicForceLayoutFactory())
            .setLabelProviderFactory(DefaultLabelProvider::new);
    }

    private static NadParameters getNadParametersWithInjectionsAdded() {
        SvgParameters svgParameters = new SvgParameters()
            .setCssLocation(SvgParameters.CssLocation.EXTERNAL_NO_IMPORT);
        NadParameters nadParameters = new NadParameters()
            .setSvgParameters(svgParameters)
            .setLayoutFactory(new BasicForceLayoutFactory())
            .setLabelProviderFactory(DefaultLabelProvider::new);
        nadParameters.getLayoutParameters().setInjectionsAdded(true);
        return nadParameters;
    }

    public static void drawFourSubstationsCustomLabelAndStyle(Path demoResourcesDirectory) {
        Network network = FourSubstationsNodeBreakerFactory.create();
        Map<String, CustomLabelProvider.BranchLabels> branchLabels = new HashMap<>();
        branchLabels.put("LINE_S2S3", new CustomLabelProvider.BranchLabels("a1", "b1", "c1", "d1", "e1", "f1",
                EdgeInfo.Direction.IN, EdgeInfo.Direction.OUT, EdgeInfo.Direction.IN));
        branchLabels.put("LINE_S3S4", new CustomLabelProvider.BranchLabels("a2", "b2", "c2", "d2", "e2", "f2",
                EdgeInfo.Direction.IN, EdgeInfo.Direction.OUT, EdgeInfo.Direction.IN));
        branchLabels.put("TWT", new CustomLabelProvider.BranchLabels("a3", "b3", "c3", "d3", "e3", "f3",
                EdgeInfo.Direction.IN, EdgeInfo.Direction.OUT, EdgeInfo.Direction.IN));
        branchLabels.put("HVDC1", new CustomLabelProvider.BranchLabels("a4", "b4", "c4", "d4", "e4", "f4",
                EdgeInfo.Direction.IN, EdgeInfo.Direction.OUT, EdgeInfo.Direction.IN));
        branchLabels.put("HVDC2", new CustomLabelProvider.BranchLabels("a5", "b5", "c5", "d5", "e5", "f5",
                EdgeInfo.Direction.IN, EdgeInfo.Direction.OUT, EdgeInfo.Direction.IN));

        Map<String, VoltageLevelLegend> vlDescriptions = new HashMap<>();
        var vl1Legend = new VoltageLevelLegend(
                List.of("S1VL1 description1"),
                List.of(),
                Map.of("S1VL1_0", "S1VL1_0 description"));
        var vl2Legend = new VoltageLevelLegend(
                List.of("S1VL2 description1"),
                List.of(),
                Map.of("S1VL2_0", "S1VL2_0 description"));
        var vl3Legend = new VoltageLevelLegend(
                List.of("S2VL1 description1"),
                List.of(),
                Map.of("S2VL1_0", "S2VL1_0 description"));
        var vl4Legend = new VoltageLevelLegend(
                List.of("S3VL1 description1"),
                List.of(),
                Map.of("S3VL1_0", "S3VL1_0 description"));
        var vl5Legend = new VoltageLevelLegend(
                List.of("S4VL1 description1"),
                List.of(),
                Map.of("S4VL1_0", "S4VL1_0 description"));
        vlDescriptions.put("S1VL1", vl1Legend);
        vlDescriptions.put("S1VL2", vl2Legend);
        vlDescriptions.put("S2VL1", vl3Legend);
        vlDescriptions.put("S3VL1", vl4Legend);
        vlDescriptions.put("S4VL1", vl5Legend);

        Map<String, CustomLabelProvider.ThreeWtLabels> threeWtLabels = new HashMap<>();
        Map<String, CustomLabelProvider.InjectionLabels> injectionLabels = new HashMap<>();

        LabelProvider labelProvider = new CustomLabelProvider(branchLabels, threeWtLabels, injectionLabels, vlDescriptions);

        Map<String, CustomStyleProvider.BusNodeStyles> busNodesStyles = new HashMap<>();
        busNodesStyles.put("S1VL1_0", new CustomStyleProvider.BusNodeStyles("red", "black", "4px"));
        busNodesStyles.put("S1VL2_0", new CustomStyleProvider.BusNodeStyles("blue", "black", "4px"));
        busNodesStyles.put("S2VL1_0", new CustomStyleProvider.BusNodeStyles("yellow", "black", "4px"));
        busNodesStyles.put("S3VL1_0", new CustomStyleProvider.BusNodeStyles("green", "black", "2px"));
        busNodesStyles.put("S4VL1_0", new CustomStyleProvider.BusNodeStyles("purple", "black", "2px"));

        Map<String, CustomStyleProvider.EdgeStyles> edgesStyles = new HashMap<>();
        edgesStyles.put("LINE_S2S3", new CustomStyleProvider.EdgeStyles("blue", "16px", "12,12", "blue", "16px", "12,3,12"));
        edgesStyles.put("LINE_S3S4", new CustomStyleProvider.EdgeStyles("green", "3px", null, "green", "3px", null));
        edgesStyles.put("TWT", new CustomStyleProvider.EdgeStyles("yellow", "4px", null, "blue", "4px", null));

        Map<String, CustomStyleProvider.ThreeWtStyles> threeWtsStyles = new HashMap<>();

        StyleProvider styleProvider = new CustomStyleProvider(busNodesStyles, edgesStyles, threeWtsStyles);

        SvgParameters svgParameters = new SvgParameters()
                .setCssLocation(SvgParameters.CssLocation.EXTERNAL_NO_IMPORT);

        NadParameters nadParameters = new NadParameters()
                .setSvgParameters(svgParameters)
                .setLayoutFactory(new BasicForceLayoutFactory())
                .setLabelProviderFactory((n, s) -> labelProvider)
                .setStyleProviderFactory(n -> styleProvider);

        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("nad-four-substations_custom.svg"),
                nadParameters,
                VoltageLevelFilter.NO_FILTER);
    }

    private static NadParameters getNadParametersWithDoubleArrows() {
        SvgParameters svgParameters = new SvgParameters()
            .setCssLocation(SvgParameters.CssLocation.EXTERNAL_NO_IMPORT);
        NadParameters nadParameters = new NadParameters()
                .setSvgParameters(svgParameters)
                .setLayoutFactory(new BasicForceLayoutFactory())
                //.setStyleProviderFactory(this::getStyleProvider)
                .setLabelProviderFactory((network1, svgParameters1) -> new DefaultLabelProvider.Builder()
                    .setDoubleArrowsDisplayed(true)
                    .setInfoSideInternal(EdgeInfoEnum.REACTIVE_POWER)
                    .setInfoSideExternal(EdgeInfoEnum.ACTIVE_POWER)
                    .setInfoMiddleSide1(EdgeInfoEnum.REACTIVE_POWER)
                    .setInfoMiddleSide2(EdgeInfoEnum.ACTIVE_POWER)
                    .build(network1, svgParameters1)
                );
        return nadParameters;
    }

    public static void drawNetworkWithSvcVscScDlDoubleArrows(Path demoResourcesDirectory) {
        Network network = Networks.createNetworkWithSvcVscScDl();
        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("nad-double-arrows-with-middle-values"),
                getNadParametersWithDoubleArrows(),
                VoltageLevelFilter.NO_FILTER);
    }

    private static NadParameters getNadParametersWithComponents() {
        SvgParameters svgParameters = new SvgParameters()
                .setCssLocation(SvgParameters.CssLocation.EXTERNAL_NO_IMPORT);
        NadParameters nadParameters = new NadParameters()
                .setSvgParameters(svgParameters)
                .setLayoutFactory(new BasicForceLayoutFactory())
                .setLabelProviderFactory((network1, svgParameters1) -> new DefaultLabelProvider(network1, svgParameters1) {

                    @Override
                    public Optional<EdgeInfo> getBranchEdgeInfo(String branchId, BranchEdge.Side side, String branchType) {
                        return Optional.of(new EdgeInfo("Name", "Name", EdgeInfo.Direction.OUT, "int", "ext", "FLASH"));
                    }

                    @Override
                    public Optional<EdgeInfo> getBranchEdgeInfo(String branchId, String branchType) {
                        return Optional.of(new EdgeInfo("Name", "Name", 1, "side1", "side2", "LOCK"));
                    }

                    @Override
                    public Optional<EdgeInfo> getThreeWindingTransformerEdgeInfo(String threeWindingTransformerId, ThreeWtEdge.Side side) {
                        return Optional.of(new EdgeInfo("Name", "Name", EdgeInfo.Direction.IN, "int", "ext"));
                    }
                }
                        );
        return nadParameters;
    }

    public static void drawNetworkWithTwoVoltageLevelsAndComponents(Path demoResourcesDirectory) {
        Network network = Networks.createTwoVoltageLevels();
        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("nad-edge-info-components"),
                getNadParametersWithComponents(),
                VoltageLevelFilter.NO_FILTER);
    }

    public static void drawFourSubstationsWithInjections(Path demoResourcesDirectory) {
        Network network = FourSubstationsNodeBreakerFactory.create();
        // Open the coupler to get a two-nodes voltage level
        network.getSwitch("S1VL2_COUPLER").setOpen(true);
        // Add shunt capacitor
        VoltageLevel s1vl2 = network.getVoltageLevel("S1VL2");
        s1vl2.getNodeBreakerView().newDisconnector().setId("S1VL2_BBS1_SCC_DISCONNECTOR").setOpen(true).setNode1(0).setNode2(24).add();
        s1vl2.getNodeBreakerView().newBreaker().setId("S1VL2_BBS1_SCC_BREAKER").setOpen(false).setNode1(24).setNode2(25).add();
        ShuntCompensator shuntCapacitor = s1vl2.newShuntCompensator()
                .setId("SHUNT_CAPACITOR")
                .setNode(25)
                .setSectionCount(1)
                .newLinearModel()
                .setMaximumSectionCount(1)
                .setBPerSection(0.032)
                .add()
                .add();
        shuntCapacitor.getTerminal().setQ(1920.0).setP(0.);
        // Add battery
        VoltageLevel s1vl1 = network.getVoltageLevel("S1VL1");
        s1vl1.getNodeBreakerView().newDisconnector().setId("S1VL1_BATTERY_DISCONNECTOR").setNode1(0).setNode2(5).add();
        s1vl1.getNodeBreakerView().newBreaker().setId("S1VL1_BATTERY_BREAKER").setNode1(5).setNode2(6).add();
        Battery battery = s1vl1.newBattery()
                .setId("BATTERY")
                .setNode(6)
                .setTargetP(50.)
                .setTargetQ(2.)
                .setMinP(-5)
                .setMaxP(60)
                .add();
        battery.getTerminal().setP(15.);
        // Override NaN value on shunt
        network.getShuntCompensator("SHUNT").getTerminal().setP(0.);

        // Add voltage levels to S3
        Substation s3 = network.getSubstation("S3");
        VoltageLevel s3vl2 = createVoltageLevel(s3, "S3VL2");
        createBusbar(s3vl2, "S3VL2_BBS1", 0);
        createBusbar(s3vl2, "S3VL2_BBS2", 1);
        VoltageLevel s3vl3 = createVoltageLevel(s3, "S3VL3");
        createBusbar(s3vl3, "S3VL3_BBS1", 0);
        createBusbar(s3vl3, "S3VL3_BBS2", 1);
        // Add substation S5 and its voltage level
        Substation s5 = network.newSubstation()
                .setId("S5")
                .add();
        VoltageLevel s5vl1 = createVoltageLevel(s5, "S5VL1");
        createBusbar(s5vl1, "S5VL1_BBS1", 0);
        // add couplers between busbar sections
        createSwitch(s3vl2, "S3VL2_BBS1_COUPLER_DISCONNECTOR", SwitchKind.DISCONNECTOR, false, 0, 26);
        createSwitch(s3vl2, "S3VL2_BBS2_COUPLER_DISCONNECTOR", SwitchKind.DISCONNECTOR, false, 1, 27);
        createSwitch(s3vl2, "S3VL2_COUPLER", SwitchKind.BREAKER, true, 26, 27);
        createSwitch(s3vl3, "S3VL3_BBS1_COUPLER_DISCONNECTOR", SwitchKind.DISCONNECTOR, false, 0, 31);
        createSwitch(s3vl3, "S3VL3_BBS2_COUPLER_DISCONNECTOR", SwitchKind.DISCONNECTOR, false, 1, 32);
        createSwitch(s3vl3, "S3VL3_COUPLER", SwitchKind.BREAKER, true, 31, 32);
        // add loads to S3VL2
        createSwitch(s3vl2, "S3VL2_BBS1_LD1_DISCONNECTOR", SwitchKind.DISCONNECTOR, true, 0, 33);
        createSwitch(s3vl2, "S3VL2_BBS2_LD1_DISCONNECTOR", SwitchKind.DISCONNECTOR, false, 1, 33);
        createSwitch(s3vl2, "S3VL2_BBS_LD1_BREAKER", SwitchKind.BREAKER, false, 33, 34);
        createLoad(s3vl2, "LOAD1_S3VL2", 34);
        createSwitch(s3vl2, "S3VL2_BBS1_LD2_DISCONNECTOR", SwitchKind.DISCONNECTOR, true, 0, 35);
        createSwitch(s3vl2, "S3VL2_BBS2_LD2_DISCONNECTOR", SwitchKind.DISCONNECTOR, false, 1, 35);
        createSwitch(s3vl2, "S3VL2_BBS_LD2_BREAKER", SwitchKind.BREAKER, false, 35, 36);
        createLoad(s3vl2, "LOAD2_S3VL2", 36);
        // add three windings transformer to S3
        VoltageLevel s3vl1 = network.getVoltageLevel("S3VL1");
        createSwitch(s3vl1, "S3VL1_3WT5_BREAKER", SwitchKind.BREAKER, false, 0, 28);
        createSwitch(s3vl2, "S3VL2_3WT5_BREAKER", SwitchKind.BREAKER, false, 0, 29);
        createSwitch(s3vl3, "S3VL3_3WT5_BREAKER", SwitchKind.BREAKER, false, 0, 30);
        ThreeWindingsTransformerAdder threeWindingsTransformerAdder = s3.newThreeWindingsTransformer()
                .setId("THREEWT_S3")
                .setRatedU0(225);
        threeWindingsTransformerAdder.newLeg1()
                .setNode(28)
                .setR(0.001)
                .setX(0.000001)
                .setB(0)
                .setG(0)
                .setRatedU(400.0)
                .setVoltageLevel("S3VL1")
                .add();
        threeWindingsTransformerAdder.newLeg2()
                .setNode(29)
                .setR(0.1)
                .setX(0.00001)
                .setB(0)
                .setG(0)
                .setRatedU(225.0)
                .setVoltageLevel("S3VL2")
                .add();
        threeWindingsTransformerAdder.newLeg3()
                .setNode(30)
                .setR(0.01)
                .setX(0.0001)
                .setB(0)
                .setG(0)
                .setRatedU(225)
                .setVoltageLevel("S3VL3")
                .add();
        threeWindingsTransformerAdder.add();
        // add line between S3 and S5
        createSwitch(s3vl3, "S3VL3_BBS_LINES3S5_DISCONNECTOR", SwitchKind.DISCONNECTOR, false, 1, 37);
        createSwitch(s3vl3, "S3VL3_LINES3S5_BREAKER", SwitchKind.BREAKER, false, 37, 38);
        createSwitch(s5vl1, "S5VL1_BBS_LINES3S5_DISCONNECTOR", SwitchKind.DISCONNECTOR, false, 0, 39);
        createSwitch(s5vl1, "S5VL1_LINES3S5_BREAKER", SwitchKind.BREAKER, false, 39, 40);
        createLine(network, "LINE_S3S5", "S3VL3", "S5VL1", 38, 40);
        // add line between S3 and S3
        createSwitch(s3vl2, "S3VL2_BBS_LINES3S3_BBS1_DISCONNECTOR", SwitchKind.DISCONNECTOR, false, 0, 41);
        createSwitch(s3vl2, "S3VL2_LINES3S3_BBS1_BREAKER", SwitchKind.BREAKER, false, 41, 42);
        createSwitch(s3vl2, "S3VL2_BBS_LINES3S3_BBS2_DISCONNECTOR", SwitchKind.DISCONNECTOR, false, 1, 43);
        createSwitch(s3vl2, "S3VL2_LINES3S3_BBS2_BREAKER", SwitchKind.BREAKER, false, 43, 44);
        createLine(network, "LINE_S3S3", "S3VL2", "S3VL2", 42, 44);
        // set angle and V in buses
        network.getBusbarSection("S3VL2_BBS1").getTerminal().getBusView().getBus()
                .setV(224.6139)
                .setAngle(2.2822);
        network.getBusbarSection("S3VL2_BBS2").getTerminal().getBusView().getBus()
                .setV(224.6139)
                .setAngle(2.2822);
        network.getBusbarSection("S3VL3_BBS1").getTerminal().getBusView().getBus()
                .setV(224.6139)
                .setAngle(2.2822);
        network.getBusbarSection("S3VL3_BBS2").getTerminal().getBusView().getBus()
                .setV(224.6139)
                .setAngle(2.2822);
        network.getBusbarSection("S5VL1_BBS1").getTerminal().getBusView().getBus()
                .setV(224.6139)
                .setAngle(2.2822);

        NetworkAreaDiagram.draw(network, demoResourcesDirectory.resolve("nad-four-substations-injections.svg"),
                getNadParametersWithInjectionsAdded(),
                VoltageLevelFilter.NO_FILTER);
    }

    private static VoltageLevel createVoltageLevel(Substation s, String id) {
        return s.newVoltageLevel()
                .setId(id)
                .setNominalV(225.0)
                .setLowVoltageLimit(220.0)
                .setHighVoltageLimit(240.0)
                .setTopologyKind(TopologyKind.NODE_BREAKER)
                .add();
    }

    private static void createBusbar(VoltageLevel vl, String id, int node) {
        vl.getNodeBreakerView().newBusbarSection()
                .setId(id)
                .setName(id)
                .setNode(node)
                .add();
    }

    private static void createSwitch(VoltageLevel vl, String id, SwitchKind kind, boolean open, int node1, int node2) {
        vl.getNodeBreakerView().newSwitch()
                .setId(id)
                .setName(id)
                .setKind(kind)
                .setRetained(kind.equals(SwitchKind.BREAKER))
                .setOpen(open)
                .setFictitious(false)
                .setNode1(node1)
                .setNode2(node2)
                .add();
    }

    private static void createLoad(VoltageLevel vl, String id, int node) {
        Load load = vl.newLoad()
                .setId(id)
                .setLoadType(LoadType.UNDEFINED)
                .setP0(80)
                .setQ0(10)
                .setNode(node)
                .add();
        load.getTerminal().setP(80.0).setQ(10.0);
    }

    private static void createLine(Network network, String id, String vl1, String vl2, int node1, int node2) {
        Line line = network.newLine()
                .setId(id)
                .setR(0.009999999)
                .setX(13.100000024)
                .setG1(0.0)
                .setB1(0.0)
                .setG2(0.0)
                .setB2(0.0)
                .setNode1(node1)
                .setVoltageLevel1(vl1)
                .setNode2(node2)
                .setVoltageLevel2(vl2)
                .add();
        line.getTerminal1().setP(240.0036).setQ(2.1751);
        line.getTerminal2().setP(-240.0).setQ(2.5415);
        line.getOrCreateSelectedOperationalLimitsGroup1().newCurrentLimits()
                .setPermanentLimit(931.0)
                .add();
        line.getOrCreateSelectedOperationalLimitsGroup2().newCurrentLimits()
                .setPermanentLimit(931.0)
                .beginTemporaryLimit()
                .setName("IST")
                .setValue(1640.0)
                .setFictitious(true)
                .setAcceptableDuration(Integer.MAX_VALUE)
                .endTemporaryLimit()
                .beginTemporaryLimit()
                .setName("LD71")
                .setValue(Double.MAX_VALUE)
                .setAcceptableDuration(60)
                .endTemporaryLimit()
                .add();
    }
}
