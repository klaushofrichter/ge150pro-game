// Types of what the rules use from the protocol library (assets/ge150.js, built from src/ge150/).
import type { ModuleSnap } from "../rules.ts";
export const PRESET_COUNT: number;
export const SLOT_COUNT: number;
/** "2A" for preset 5. */
export function presetLabel(index: number): string;
/** A module state as the pedal can have it: null for an unknown model, values moved into the model's ranges. */
export function withinCatalog(slot: number, m: ModuleSnap): ModuleSnap | null;
