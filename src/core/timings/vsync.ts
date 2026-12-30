/** One 60 Hz vsync, the target's frame (docs/direction/mach-playbook.md §1). */
export const VSYNC_MS = 1000 / 60;

/** Whole 60 Hz vsyncs an interval missed: none at or under 16.67 ms. */
export function missedVsyncs(intervalMs: number): number {
	if (intervalMs <= VSYNC_MS) return 0;
	return Math.max(0, Math.round(intervalMs / VSYNC_MS) - 1);
}
