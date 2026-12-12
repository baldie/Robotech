// The city's floor (#902): the shared cases that drive the Veritech at the
// street across a seeded sample of points and modes. floor.test.ts runs a
// few in ci:fast, floor.sweep.test.ts many more, in `npm test`, `npm run ci`
// and CI's `ci` job (#472).
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { tuningAt } from '../guardian/guardian';
import type { InputIntent } from '../input/intent';
import type { RunInput } from '../run';
import { battloid, cityRules, layout, pose, start, within } from './hold.checks';

export type FloorMode = 'guardian' | 'battloid' | 'hop';

export interface FloorCase {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** The nose's dip: 0 level, up to steep. */
	readonly dip: number;
	readonly throttle: number;
	readonly boost: boolean;
	/** The step the transform (or the Battloid hold) is pressed on. */
	readonly press: number;
	readonly mode: FloorMode;
}

/** `n` cases from `seed`: a point over a street, low over it, at every throttle and dip, in every mode. */
export function floorCases(seed: number, n: number): FloorCase[] {
	const rand = seeded(seed);
	const streets = layout.streets;
	const modes: FloorMode[] = ['guardian', 'battloid', 'hop'];
	const out: FloorCase[] = [];
	for (let i = 0; i < n; i++) {
		const s = streets[Math.floor(rand() * streets.length)]!;
		const along = s.from + 40 + rand() * Math.max(0, s.to - s.from - 80);
		const across = s.at + (rand() - 0.5) * (s.width - 8);
		out.push({
			x: s.axis === 'x' ? along : across,
			z: s.axis === 'x' ? across : along,
			y: 0.5 + rand() * 16,
			dip: rand() < 0.3 ? 0 : rand() * 0.6,
			throttle: rand() < 0.4 ? 0 : rand(),
			boost: rand() < 0.2,
			press: Math.floor(rand() * 6),
			mode: modes[i % modes.length]!
		});
	}
	return out;
}

/** Steps one case for four seconds, failing on any step that leaves the hold (`within`: under the street included). */
export function driveAtFloor(c: FloorCase) {
	const r = c.mode === 'guardian' ? cityRules({ intro: null }) : battloid({ intro: null });
	const heading = Math.atan2(c.z, c.x) + Math.PI;
	const nose = { x: Math.cos(heading), y: -c.dip, z: Math.sin(heading) };
	const rules = { ...r, spawn: pose({ x: c.x, y: c.y, z: c.z }, nose) };
	const intent = (step: number): InputIntent => ({
		pitch: 0,
		yaw: 0,
		roll: 0,
		throttle: c.throttle,
		boost: c.boost,
		// Battloid's thruster hop, pressed now and then once it stands.
		...(c.mode === 'hop' ? { hop: step % 50 === 49 } : {})
	});
	let step = 0;
	let holdStep = 0;
	const input: RunInput = {
		launch: () => false,
		intent: () => intent(step),
		transform: () => c.mode === 'guardian' && step++ === c.press,
		hold: () => {
			const now = holdStep++;
			if (c.mode !== 'guardian') step++;
			return c.mode !== 'guardian' && now === c.press;
		}
	};
	const run = within(start(rules), input, rules, 60 * 4);
	const label = JSON.stringify(c);
	expect(run.mode?.form, label).not.toBe('fighter');
	const t = tuningAt(
		rules.guardian!.tuning,
		run.mode!.stand,
		run.mode!.park,
		run.mode!.crouch ?? 0
	);
	// The soles on or over the street: never under it.
	expect(run.craft.position.y - t.footHeight, label).toBeGreaterThan(-0.5);
}

/** Registers one test over `cases`. */
export function floorSample(name: string, cases: readonly FloorCase[]) {
	it(name, () => {
		for (const c of cases) driveAtFloor(c);
	});
}
