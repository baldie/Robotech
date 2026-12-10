/**
 * The Veritech's telemetry, cockpit only (#552). David: "those are veritech
 * telemetry information and when you're not in the veritech you cannot
 * access that". On foot the run's meters (fuel, missiles, shield, gun), the
 * intruder's marker and the missiles' lock go; the pilot keeps what they
 * carry: the protoculture radar (#415), the pickup word, the ? and ! (#449),
 * their own Veritech's mark (#451) and the on-foot hint.
 *
 * Back in the cockpit they boot up: shown at once, flickering in for BOOT_MS
 * (the look is `body[data-telemetry='boot']` in src/ui/theme.css). The speed
 * row has hidden on foot since #495 (instruments.ts) and stays as it is.
 *
 * `?telemetry=always` keeps it all on foot too, as before: the kill switch.
 */

/** How long the telemetry takes to boot up on getting back in, ms. */
export const BOOT_MS = 600;

export type TelemetryPhase = 'off' | 'boot' | 'on';

/** True (the default) hides the telemetry on foot; `?telemetry=always` keeps it. */
export function pickTelemetry(search: string): boolean {
	return new URLSearchParams(search).get('telemetry')?.trim().toLowerCase() !== 'always';
}

/** Off on foot; booting for BOOT_MS after boarding (`sinceBoardMs`, null if never out); else on. */
export function telemetryPhase(out: boolean, sinceBoardMs: number | null): TelemetryPhase {
	if (out) return 'off';
	return sinceBoardMs !== null && sinceBoardMs < BOOT_MS ? 'boot' : 'on';
}

/**
 * Each frame, whether the pilot is out: writes the phase to `body`'s
 * `data-telemetry` when it changes, and returns whether the telemetry shows.
 */
export function createTelemetry(
	body: { dataset: Record<string, string | undefined> },
	{ hide = true, now = () => performance.now() }: { hide?: boolean; now?: () => number } = {}
) {
	let wasOut = false;
	let boardedAt: number | null = null;
	return {
		update(out: boolean): boolean {
			const away = hide && out;
			const t = now();
			if (wasOut && !away) boardedAt = t;
			wasOut = away;
			const phase = telemetryPhase(away, boardedAt === null ? null : t - boardedAt);
			if (phase === 'on') boardedAt = null;
			if (body.dataset['telemetry'] !== phase) body.dataset['telemetry'] = phase;
			return phase !== 'off';
		}
	};
}
