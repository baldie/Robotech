import { describe, expect, it } from 'vitest';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { cityLayout as shippedCity } from '../city/simCity';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { rotateVector, type Vec3 } from '../math';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import { cityWorld } from '../world/city';
import { clearLine } from './alert';
import { cityRoam } from './cityRoam';
import type { Lead } from './lead';
import { roamWorld, sheltered, startRoam, stepRoam, type Quarry } from './roam';

/**
 * #2147: a foe that has spotted the pilot on foot knows only where it last had
 * them once they are out of its sight. It hunts that remembered point, not the
 * pilot's live position behind a building, and once its alert drops to `?` it
 * holds its fire.
 */
const shipped = shippedCity('', 5);
const world = roamWorld(shipped, cityWorld(shipped));
const rules = cityRoam(world, CITY_BEHAVIOUR, '')!;
const boulevard = shipped.streets.find((s) => s.median > 0)!.at;
const mid = world.xs[Math.floor(world.xs.length / 2)]!;
const afoot = (position: Vec3): Quarry => ({ position, afoot: true, forward: null });

/** A grunt Regult on the boulevard facing +x, in the mood to hunt and staying in it. */
function grunt(): Lead {
	const at = { x: mid, y: REGULT.stand, z: boulevard };
	const made = startRoam(
		{
			travelled: 0,
			position: at,
			before: at,
			orientation: lookRotation({ x: 1, y: 0, z: 0 }),
			moving: true,
			health: createHealth('grunt'),
			role: 'tactical',
			walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 }
		},
		rules
	);
	return { ...made, roam: { ...made.roam!, whim: 0.9, whimTarget: 0.9, whimMs: 1e9 } };
}

/**
 * Steps (at most 10 s) till it has spotted the pilot at `seen` and is hunting
 * them; `looking`, and till its eyes look again on its next step (guide/alert
 * `lookMs`).
 */
function spotted(seen: Vec3, looking = false): Lead {
	let l = grunt();
	for (let ms = 0; ms < 10_000; ms += STEP_MS) {
		l = stepRoam(l, rules, afoot(seen), STEP_MS).lead;
		const alert = l.roam!.alert;
		if (
			alert?.state === 'spotted' &&
			l.roam!.brain.action === 'hunt' &&
			(!looking || alert.lookMs <= STEP_MS)
		)
			return l;
	}
	throw new Error('it never spotted and hunted the pilot');
}

const open: Vec3 = { x: mid + 120, y: 0, z: boulevard };

/** Its heading on the ground, as a bearing (atan2 of z over x). */
function yaw(l: Lead): number {
	const forward = rotateVector(l.orientation, { x: 0, y: 0, z: 1 });
	return Math.atan2(forward.z, forward.x);
}

/** The turn, 0 to pi, between two bearings. */
function turn(a: number, b: number): number {
	return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

describe('a spotted foe that loses sight of the pilot on foot (#2147)', () => {
	it('the pilot stands in the open on the boulevard, as the test needs', () => {
		expect(sheltered(world, open)).toBe(false);
	});

	it('hunts where it last had them, not where they have gone behind a building', () => {
		// It looks again on its next step: the pilot is gone from where it last saw them.
		const had = spotted(open, true);
		const eye = { x: had.position.x, y: had.position.y + 2, z: had.position.z };
		const bearing = (p: Vec3) => Math.atan2(p.z - had.position.z, p.x - had.position.x);
		// Round the corner of a cross street: out in the open, but out of its sight.
		const hidden: Vec3[] = [];
		for (const x of world.xs) {
			if (Math.abs(x - had.position.x) < 30 || Math.abs(x - had.position.x) > 200) continue;
			for (const dz of [-100, -80, -60, -40, 40, 60, 80, 100]) {
				const p = { x, y: 0, z: boulevard + dz };
				if (!sheltered(world, p) && !clearLine(world, eye, { ...p, y: 1.4 })) hidden.push(p);
			}
		}
		/** `seconds` of the silent pilot standing at `at`; null if it ever saw them or lost them. */
		const after = (at: Vec3, seconds: number): Lead | null => {
			let l = had;
			for (let ms = 0; ms < seconds * 1000; ms += STEP_MS) {
				l = stepRoam(l, rules, afoot(at), STEP_MS).lead;
				if (l.roam!.alert?.state !== 'spotted' || l.roam!.alert.sees) return null;
			}
			return l;
		};
		// Two such places, well apart round it: it cannot tell them apart, so it does the same.
		let compared = 0;
		let tried = 0;
		for (let i = 0; i < hidden.length && compared < 3 && tried < 40; i++)
			for (let j = i + 1; j < hidden.length && compared < 3 && tried < 40; j++) {
				const a = hidden[i]!;
				const b = hidden[j]!;
				if (turn(bearing(a), bearing(b)) < Math.PI / 4) continue;
				tried++;
				const atA = after(a, 1.5);
				const atB = atA && after(b, 1.5);
				if (!atA || !atB) continue;
				compared++;
				// It keeps its eyes on where it had them, not on where they went.
				const there = bearing(had.roam!.alert!.at!);
				expect(turn(yaw(atA), there)).toBeLessThan(turn(yaw(atA), bearing(a)));
				expect(turn(yaw(atB), there)).toBeLessThan(turn(yaw(atB), bearing(b)));
				expect(atA.roam!.alert!.at).toEqual(had.roam!.alert!.at);
				expect(atA.orientation).toEqual(atB.orientation);
				expect(atA.position).toEqual(atB.position);
			}
		expect(compared).toBeGreaterThan(0);
	});

	it('holds its fire once its alert has dropped to ? (heard), the pilot just out of its sight', () => {
		let l = spotted(open);
		let heardShots = 0;
		let heardSteps = 0;
		let heardHunting = 0;
		let wasSpotted = false;
		for (let ms = 0; ms < 8000; ms += STEP_MS) {
			// The pilot keeps 176 m off down the boulevard: past a grunt's 170 m on foot, still in its line.
			const pilot = { x: l.position.x + 176, y: 0, z: boulevard };
			expect(sheltered(world, pilot)).toBe(false);
			const out = stepRoam(l, rules, afoot(pilot), STEP_MS);
			l = out.lead;
			const state = l.roam!.alert?.state;
			if (state === 'spotted') wasSpotted = true;
			if (state === 'heard' && wasSpotted) {
				heardSteps++;
				if (l.roam!.brain.action === 'hunt') heardHunting++;
				heardShots += out.shots.filter((s) => s.kind === 'pulse').length;
			}
			if (heardSteps > 60) break;
		}
		// Its brain still held the hunt a few steps after the ? came up: the window the shots came in.
		expect(heardHunting).toBeGreaterThan(0);
		expect(heardShots).toBe(0);
	});
});
