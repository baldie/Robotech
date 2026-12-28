/**
 * `?shotsky=<s>` (#3431, capture and test only; `sim`): the wave the Earth town's run
 * opens on (`?wave=`), that many seconds into coming down out of the sky. By the very
 * steps that bring it down, so it is where it would be by then.
 */
import { STEP_MS } from '../loop';
import type { Run, RunRules } from '../run';

export interface SkyStage {
	readonly kind: 'sky';
	readonly s: number;
}

export const isFallen = (n: unknown): n is number =>
	typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 60;

export function pickShotSky(search: string): SkyStage | null {
	const s = Number(new URLSearchParams(search).get('shotsky') ?? NaN);
	return isFallen(s) ? { kind: 'sky', s } : null;
}

/** `run` staged so; the same run with nobody in the sky. */
export function skyPose(run: Run, rules: RunRules, { s }: SkyStage): Run {
	const code = rules.invid?.code;
	if (!code || !rules.scouts || !run.scouts) return run;
	let scouts = [...run.scouts];
	for (let t = 0; t < (s * 1000) / STEP_MS; t++)
		scouts = scouts.map((o) => code.comesDown(o, run, rules, scouts)?.scout ?? o);
	return { ...run, scouts };
}
