// Components
export * from './components/Accordion';
export * from './components/ActionPlan';
export * from './components/ActivityFeed';
export * from './components/AddContactModal';
export type { ContactAddress } from './components/AddContactModal';
export * from './components/AdditionalFields';
export * from './components/Address';
// AG Grid is exported via a separate entry point: @mieweb/ui/ag-grid
// This avoids forcing ag-grid-community/ag-grid-react on all consumers.
// See: src/ag-grid.ts
// Same with DataVis (src/datavis.ts)
// Kerebron editors (RichEditor/CodeEditor) are exported via @mieweb/ui/kerebron
// to keep @kerebron/* (and its WASM/CSS) optional. See: src/kerebron.ts
export * from './components/AI';
export * from './components/Alert';
export * from './components/AlertDialog';
export * from './components/AllergyList';
export * from './components/AppHeader';
export * from './components/Assessment';
export * from './components/AssociationList';
export * from './components/AudioPlayer';
export * from './components/AudioRecorder';
export * from './components/AuthDialog';
export * from './components/Autocomplete';
export * from './components/EntitySearch';
export * from './components/ContactImport';
export type { ContactAddress as ContactImportAddress } from './components/ContactImport';
export * from './components/Avatar';
export * from './components/AvatarGroup';
export * from './components/Badge';
export * from './components/BoardView';
export * from './components/BookingDialog';
export * from './components/Breadcrumb';
export * from './components/BusinessHours';
export * from './components/BusinessHoursEditor';
export * from './components/Button';
export * from './components/ButtonGroup';
export * from './components/Card';
export * from './components/CalendarHeatmap';
export * from './components/CalendarView';
export * from './components/CaseManagementHeader';
export * from './components/ChatComposer';
export * from './components/Checkbox';
// CodeLookup itself ships a module worker and is NOT exported here (apps import
// it from their own bundler). Only its worker-free provider/context is safe to
// ship in the main entry — it distributes an app-injected CodeLookup.
export {
  CodeLookupProvider,
  useCodeLookupConfig,
  type AssessmentCodingConfig,
  type CodingPurpose,
  type CodeLookupComponent,
  type CodeLookupMemoryDefaults,
  type CodeLookupProviderConfig,
  type CodeLookupProviderProps,
} from './components/CodeLookup/context';
export * from './components/ConditionEditor';
export * from './components/CheckrIntegration';
export * from './components/ClampedText';
export * from './components/CollabStatus';
export * from './components/Collapsible';
export * from './components/CommandPalette';
export * from './components/CompletenessMeter';
export * from './components/ConfirmDialog';
export * from './components/ConnectionStatus';
export * from './components/CountBadge';
export * from './components/CountryCodeDropdown';
export * from './components/CountryDropdown';
export * from './components/CookieConsent';
export * from './components/CopyButton';
export * from './components/CSVColumnMapper';
export * from './components/CustomizableDashboard';
export * from './components/DashboardWidget';
export * from './components/DateInput';
export * from './components/DateRangePicker';
export * from './components/DocumentScanner';
export * from './components/DockablePanel';
export * from './components/Dropdown';
export * from './components/DropzoneOverlay';
export * from './components/ClaimProviderForm';
export * from './components/CreateInvoiceModal';
// CreateReferralModal exports ServiceOption which conflicts with ProviderSearchFilters
export {
  CreateReferralModal,
  type CreateReferralModalProps,
  type Employee,
  type ReferralData,
} from './components/CreateReferralModal';
export * from './components/EditUserRoleModal';
export * from './components/EmailEditor';
export * from './components/EmployeeForm';
export * from './components/EmployeeProfile';
export * from './components/EmployerContactCard';
export * from './components/EmployerList';
export * from './components/EmployerPricingCard';
export * from './components/EmployerView';
export * from './components/EmployerServiceModal';
export * from './components/ErrorPage';
export * from './components/FieldHistory';
export * from './components/FileManager';
export * from './components/FilterSummaryBar';
export * from './components/FloatingWindow';
export * from './components/HeroActionCard';
export * from './components/FreshnessBadge';
export * from './components/GanttView';
export * from './components/GlossaryTooltip';
export * from './components/HealthSurveillance';
export * from './components/HelpSupportPanel';
export * from './components/HRISProviderSelector';
export * from './components/IconBadge';
export * from './components/InlineEdit';
export * from './components/Input';
export * from './components/InventoryManager';
export * from './components/Label';
export * from './components/InviteUserModal';
export * from './components/InvoiceList';
export * from './components/KeyboardShortcutsOverlay';
export * from './components/InvoicePaymentPage';
// InvoiceView exports InvoiceLineItem which conflicts with InvoicePaymentPage
export { InvoiceView, type InvoiceViewProps } from './components/InvoiceView';
export * from './components/LanguageSelector';
export * from './components/ListView';
export * from './components/LiveOrderTracker';
export * from './components/LoadingPage';
export * from './components/LogoUploader';
export * from './components/MacroLibrary';
export * from './components/Markdown';
export * from './components/MedicationList';
export * from './components/MediaEditor';
export * from './components/MediaPlayer';
export * from './components/MediaFeed';
export * from './components/MegaMenu';
export * from './components/Messaging';
export * from './components/Modal';
export * from './components/NearbyProviderCard';
export * from './components/OrbitRing';
export * from './components/RadialExplorer';
export * from './components/NotificationCenter';
export * from './components/OnboardingWizard';
export * from './components/OrderCard';
export * from './components/OrderConfirmationWizard';
// OrderList exports OrderStatus which conflicts with OrderCard
export {
  OrderList,
  defaultOrderTabs,
  type OrderListProps,
  type OrderListTab,
} from './components/OrderList';
export * from './components/OrderEditor';
export * from './components/OrderLookupForm';
export * from './components/OrderSidebar';
export * from './components/OTPInput';
export * from './components/PageHeader';
export * from './components/Pagination';
export * from './components/PatientHeader';
export * from './components/PaymentHistoryTable';
export * from './components/PaymentMethod';
export * from './components/PendingClaimsTable';
export * from './components/PermissionsEditor';
export * from './components/PhiMask';
export * from './components/PhoneInput';
export * from './components/PhoneNumber';
export * from './components/PortalShell';
export * from './components/PresentingProblems';
export * from './components/ProblemList';
export * from './components/ProductVersion';
export * from './components/Progress';
export * from './components/PropertyList';
export * from './components/ProviderCard';
export * from './components/ProviderDetailHeader';
// Mapbox is an optional peer. Import @mieweb/ui/components/ProviderMap
// directly so the main entry stays independent of the map renderer.
// ProviderOverview exports QuickAction type which conflicts with QuickAction component
export {
  ProviderOverview,
  type ProviderOverviewProps,
  type ProviderStats,
  type RecentActivity,
} from './components/ProviderOverview';
export * from './components/ProviderSearchBar';
export * from './components/ProviderSearchFilters';
export * from './components/ProviderSelector';
export * from './components/ProviderSettings';
export * from './components/ProviderUsersTable';
export * from './components/QuickAction';
export * from './components/QuickLinksCard';
export * from './components/Radio';
export * from './components/Rating';
export * from './components/ReadingProgressBar';
export * from './components/RecordButton';
export * from './components/DictationButton';
export * from './components/RecordHeader';
export * from './components/RecordLayout';
export * from './components/RecurringServiceCard';
export * from './components/ReferenceChip';
export * from './components/RejectionModal';
export * from './components/ReorderableList';
export * from './components/ReportDashboard';
export * from './components/ResultsEntryForm';
export * from './components/TextAreaPlain';
export * from './components/TextAreaRich';
export * from './components/RichTextEditor';
export * from './components/RowActionToolbar';
export * from './components/ScheduleCalendar';
export * from './components/SchedulePicker';
export * from './components/ScrollArea';
export * from './components/Select';
export * from './components/PillSelect';
export * from './components/ServiceAccordion';
export * from './components/ServiceBadge';
export * from './components/ServiceCard';
export * from './components/ServiceGeneralSettings';
export * from './components/ServiceGrid';
export * from './components/ServicePicker';
export * from './components/ServicePricingManager';
export * from './components/ServiceShippingSettings';
export * from './components/Separator';
export * from './components/Sheet';
export * from './components/SectionSpyNav';
export * from './components/SliderCalculator';
export * from './components/SourceTip';
export * from './components/Sparkline';
// SetupServiceModal exports ServiceCategory which conflicts with ServiceAccordion
export {
  SetupServiceModal,
  type SetupServiceModalProps,
  type ServiceFormData,
} from './components/SetupServiceModal';
export * from './components/Sidebar';
export * from './components/SiteFooter';
export * from './components/SiteHeader';
export * from './components/Skeleton';
export * from './components/Slider';
export * from './components/Spinner';
export * from './components/SSOConfigForm';
export * from './components/StatCard';
export * from './components/StepIndicator';
export * from './components/StripeBadge';
export * from './components/Switch';
export * from './components/Table';
export * from './components/TableOfContents';
export * from './components/Tabs';
export * from './components/TagEditor';
export * from './components/Text';
export * from './components/Textarea';
export * from './components/ThemeProvider';
export * from './components/Timeline';
export * from './components/Toast';
export * from './components/Toggle';
export * from './components/Tooltip';
export * from './components/UserAvatar';
export * from './components/UserBadge';
export * from './components/UserPicker';
export * from './components/ViewSwitcher';
export * from './components/ViewSet';
// The contract every Modules/Views component reads through.
export * from './views/types';
export * from './components/TranscriptView';
export * from './components/VideoCard';
export * from './components/YearTimeline';
// Landing-page sections + LandingPage. Server Components import the same API
// from @mieweb/ui/templates, whose graph avoids client-only React APIs.
export * from './templates';
// `TranscriptSegment` is exported by both AI (Whisper output, seconds) and
// TranscriptView (media display schema, milliseconds). Keep the pre-existing AI
// type at the root barrel; import the media-schema type from the subpath
// `@mieweb/ui/components/TranscriptView` when needed.
export type { TranscriptSegment } from './components/AI';
export * from './components/VisuallyHidden';
// WebChartReportViewer exports DateRange which conflicts with DateRangePicker
export {
  WebChartReportViewer,
  ReportTimeRange,
  ReportDatePicker,
  type WebChartReportViewerProps,
  type SystemReport,
  type ReportResult,
  type ReportTimeRangeProps,
  type ReportDatePickerProps,
} from './components/WebChartReportViewer';
export * from './components/WebsiteInput';
export * from './components/WorkspaceSwitcher';

// Icons (lucide-react re-exports)
// Note: CloseIcon, RefreshIcon, SendIcon, and SparklesIcon are ambiguous with
// the AI module's custom icons; the explicit AI exports below take precedence
// so existing consumers keep the same components.
export * from './components/Icons';
export {
  CloseIcon,
  RefreshIcon,
  SendIcon,
  SparklesIcon,
} from './components/AI';

// Hooks
export * from './hooks';

// Motion
// Only the dependency-free half: presets, the runtime contract and the
// `Animated` primitives. `<MotionProvider>` — the one piece that imports
// `motion` — is published separately as @mieweb/ui/motion so the library stays
// an optional peer dependency. See: src/motion/entry.ts
export * from './motion';

// Utilities
export * from './utils';

// Tailwind Preset
export { miewebUIPreset, miewebUISafelist } from './tailwind-preset';

// Brand System
export * from './brands';
