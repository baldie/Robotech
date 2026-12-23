// What labReadout.test.ts and labReadout.sweep.test.ts share (#2713).
import { encounters } from '../../../tools/regult/gen2/harness';
import type { Lead } from '../../core/guide/lead';
import { experimentOf, type Generation, type Trial } from '../../core/guide/regultLab';
import { stepRoam, type RoamTrace } from '../../core/guide/roam';
import { STEP_MS } from '../../core/loop';
import { recorder } from './recorder';

/** One witnessed entry (#2115's encounter), watched through the panel's recorder. */
export function play(
	trial: Trial | null,
	exit: 'inside' | 'br',
	ms = 16000,
	/** When a car alarm starts in the street (#2498). */
	alarmAt = Infinity
) {
	const e = encounters(7)[2]!;
	const log = recorder();
	let lead: Lead = { ...e.lead, id: 1 };
	log.select(1);
	const traces: (RoamTrace | null)[] = [];
	let now = 0;
	const alarms = () => (now >= alarmAt ? [{ at: e.pts.far! }] : []);
	const rules = {
		...e.rules,
		lab: trial && experimentOf(trial, alarms),
		observe: (id: number | undefined, trace: RoamTrace) => {
			traces.push(trace);
			log.observe(id, trace);
		}
	};
	const from = e.pts.outside!;
	const inside = e.pts.inside!;
	const far = Math.hypot(inside.x - from.x, inside.z - from.z);
	for (let t = 0; t < ms; t += STEP_MS) {
		now = t;
		// Seen at the door, walks in, and from 6 s is wherever `exit` says.
		const k = Math.max(0, Math.min(1, (5.2 * (t - 1500)) / 1000 / far));
		const position =
			t >= 6000
				? e.pts[exit]!
				: { x: from.x + (inside.x - from.x) * k, y: 1, z: from.z + (inside.z - from.z) * k };
		lead = stepRoam(lead, rules, { position, afoot: true, forward: null }, STEP_MS).lead;
		log.tick(t + STEP_MS, [lead], trial?.generation);
	}
	return { lead, log, frames: log.history(), traces };
}

/** The same pod after an ordinary loss: seen in the street, then gone with no sound and no way in watched. */
export function loseIt(
	trial: Trial | null,
	{
		ms = 12000,
		soundAt = Infinity,
		pickAt = 0
	}: { ms?: number; soundAt?: number; pickAt?: number } = {}
) {
	const e = encounters(7)[2]!;
	const log = recorder();
	let lead: Lead = { ...e.lead, id: 1 };
	log.select(pickAt ? 2 : 1);
	const rules = { ...e.rules, lab: trial && experimentOf(trial, () => []), observe: log.observe };
	const from = e.pts.outside!;
	const gone = { x: from.x, y: 1, z: from.z + 5000 };
	for (let t = 0; t < ms; t += STEP_MS) {
		if (pickAt && t >= pickAt && log.id() !== 1) log.select(1);
		const sound = t >= soundAt && t < soundAt + STEP_MS;
		const quarry = {
			position: t < 2000 ? from : gone,
			afoot: true,
			forward: null,
			...(sound ? { noise: [{ at: from, reach: 1000 }] } : {})
		};
		lead = stepRoam(lead, rules, quarry, STEP_MS).lead;
		log.tick(t + STEP_MS, [lead]);
	}
	return log.history();
}
export const trials = {} as Record<Generation, Trial | null>;
export const runs = {} as Record<Generation, ReturnType<typeof play>>;
