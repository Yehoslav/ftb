/**
 * Rebuild the persisted media usage map from the current content.
 *
 * Usage rows are maintained on every content save; this task backfills existing
 * content after a schema change and is the same operation as the scanner's
 * “Resincronizează” button.
 */
import { rebuildMediaUsage } from "../lib/server/mediaUsageSync.ts";

const result = await rebuildMediaUsage();
console.log(
    `Sincronizat: ${result.references} referințe din ${result.entities} elemente de conținut.`,
);
