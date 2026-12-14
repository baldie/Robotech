// `npm run shot`'s moments in core (#1315): `?shotfoes=` and `?shotpilot=`
// staged on a real city's run, then stepped by `stepRun` with recorded input:
// the beacon marks the pods and its volley flies at them, the same run twice.
import { describe, expect, it } from 'vitest';
import { beaconPose } from '../beacon/pose';
import { allFoes } from '../body/foes';
import { placeFoes, shotFoes, streetSpots, SHOT_FOES_RING } from '../body/placeFoes';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData, type GuardianCode } from '.';
import { isRunStart, startRun } from './start';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const SEARCH = '?cityseed=5&death=off';
/**
 * A page's rules, built fresh: each new run draws the next of the rules'
 * supply and raid seeds (a retry gets new ones), so a page opened anew, as
 * every shot is, starts the stream over.
 */
const fresh = (): RunRules =>
	buildCityRules(cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: true }), code);
const rules = fresh();

/** The recorded input: hands off, the same every step. */
const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

function volleyRun(rules: RunRules): Run[] {
	const start = {
		from: 'chase' as const,
		speed: 150,
		stages: [
			{ kind: 'beacon' as const, pose: 'strike' as const, fireIn: 600, shot: 'hatch' as const },
			{ kind: 'foes' as const, count: 3 }
		]
	};
	expect(isRunStart(start)).toBe(true);
	let run = startRun(rules, start);
	const out = [run];
	for (let i = 0; i < 90; i++) {
		run = stepRun(run, still, rules).run;
		out.push(run);
	}
	return out;
}

describe('the shot stages (#1315)', () => {
	it('reads ?shotfoes= as 1 to 6, else none', () => {
		expect(shotFoes('')).toBe(0);
		expect(shotFoes('?shotfoes=3')).toBe(3);
		expect(shotFoes('?shotfoes=40')).toBe(6);
		expect(shotFoes('?shotfoes=-2')).toBe(0);
	});

	it('picks street middles on the ring, apart, the same every time', () => {
		const world = { xs: [0, 100], zs: [50] };
		const spots = streetSpots(world, { x: 40, z: 10 }, 4);
		expect(spots).toHaveLength(4);
		expect(streetSpots(world, { x: 40, z: 10 }, 4)).toEqual(spots);
		for (const s of spots) {
			expect(world.xs.includes(s.x) || world.zs.includes(s.z)).toBe(true);
			const d = Math.hypot(s.x - 40, s.z - 10);
			expect(d).toBeGreaterThanOrEqual(SHOT_FOES_RING.near);
			expect(d).toBeLessThanOrEqual(SHOT_FOES_RING.far);
		}
		for (const a of spots)
			for (const b of spots)
				if (a !== b)
					expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(SHOT_FOES_RING.apart);
	});

	it("stands pods on the street round the planted beacon, on their feet, in place of the pose's own", () => {
		const planted = beaconPose(
			startRun(rules, { from: 'chase', speed: 150, stages: [] }),
			rules,
			'strike'
		)!;
		// The pose stands its own two pods (#1282); `?shotfoes=3` stands three in their place.
		expect(allFoes(planted).filter((f) => f !== null)).toHaveLength(2);
		const run = placeFoes(planted, rules, 3);
		const foes = allFoes(run).filter((f) => f !== null);
		expect(foes).toHaveLength(3);
		const at = run.beacon!.planted!.at;
		for (const f of foes) {
			expect(f!.walker?.grounded).toBe(true);
			expect(Math.hypot(f!.position.x - at.x, f!.position.z - at.z)).toBeLessThanOrEqual(
				SHOT_FOES_RING.far + 1
			);
		}
		// Without the roam's rules there is nowhere to stand them.
		expect(placeFoes(planted, { ...rules, roam: null }, 3)).toBe(planted);
	});

	it('steps to the volley on the marked: stepRun marks the pods and fires on them, the same run twice', () => {
		const a = volleyRun(fresh());
		// The pose marks its own two pods (#1282); from the first step stepRun marks all three.
		expect(a[1]!.beacon?.marked.length).toBe(3);
		const fired = a.find((r) => (r.beacon?.strike?.rounds.length ?? 0) > 0);
		expect(fired).toBeDefined();
		const b = volleyRun(fresh());
		expect(JSON.stringify(b[b.length - 1])).toBe(JSON.stringify(a[a.length - 1]));
	});

	it('stages the pilot at a spot, parked out of the machine', () => {
		const start = {
			from: 'chase' as const,
			speed: 150,
			stages: [{ kind: 'pilot' as const, at: { x: 10, y: 0.3, z: 20 }, yaw: 1 }]
		};
		expect(isRunStart(start)).toBe(true);
		const run = startRun(rules, start);
		expect(run.foot?.position).toEqual({ x: 10, y: 0.3, z: 20 });
		expect(run.foot?.yaw).toBe(1);
		expect(run.craft.speed).toBe(0);
		expect(isRunStart({ ...start, stages: [{ kind: 'pilot', at: { x: 1 }, yaw: 0 }] })).toBe(false);
		expect(isRunStart({ ...start, stages: [{ kind: 'foes', count: 1.5 }] })).toBe(false);
	});

	it('seats the pilot in the nearest car, and a dying one dies on its first step (#810)', () => {
		const driving = buildCityRules(
			cityRulesData(`${SEARCH}&drive=on`, { seed: 5, lowPower: false, arrival: true }),
			code
		);
		const start = {
			from: 'chase' as const,
			speed: 150,
			stages: [{ kind: 'drive' as const, dying: true }]
		};
		expect(isRunStart(start)).toBe(true);
		const run = startRun(driving, start);
		expect(run.drive).toMatchObject({ health: 0, dead: false });
		const step = stepRun(run, still, driving);
		expect(step.drive?.step?.died).toBe(true);
		expect(step.run.drive?.dead).toBe(true);
		// Without the toggle there is no car to sit in.
		expect(startRun(rules, start).drive ?? null).toBeNull();
		expect(isRunStart({ ...start, stages: [{ kind: 'drive' }] })).toBe(false);
	});
});
