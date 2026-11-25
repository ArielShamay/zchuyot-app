/**
 * Design-system kit barrel. Import from "@/components/shared" (or the specific file for smaller bundles).
 * Server-safe: Money*, UnknownAmount, Claim status, NextStepHint, lists, Timeline, meters, PageSection, StickyActionBar, format utils.
 * Client ("use client"): everything with state or handlers (cards, forms, pickers, dialogs, states, SourceCitation).
 */
export * from "./format";
export * from "./money";
export * from "./status";
export * from "./cards";
export * from "./action-card";
export * from "./lists";
export * from "./meters";
export * from "./layout";
export * from "./source-citation";
export * from "./form-field";
export * from "./money-input";
export * from "./date-input";
export * from "./segmented-choice";
export * from "./entity-picker";
export * from "./file-drop";
export * from "./image-utils";
export * from "./dialogs";
export * from "./toast";
export * from "./states";
export { PageHeader } from "./page-header";
export * from "./status-picker";
