export * from './components/DataVisNITRO';

// Keep host applications on the same DataVis instance as the grid.
export {
  setDataVisLanguage,
  useView,
  type PrefsInstance,
  type ViewInstance,
} from '@mieweb/datavis';

// NITRO-backed orders grids (chart-wide + current-encounter views over the
// HealthSurveillance order history). Live in the datavis entry because they
// use the bundled DataVis engine. The pure row builders
// (buildChartOrderRows/buildEncounterOrderRows) are in the main entry.
export {
  ChartOrdersGrid,
  EncounterOrdersGrid,
  type ChartOrdersGridProps,
  type EncounterOrdersGridProps,
} from './components/HealthSurveillance/OrdersGrid';
export {
  OrdersGroupPresets,
  type GroupPreset,
} from './components/HealthSurveillance/ordersGridShared';
