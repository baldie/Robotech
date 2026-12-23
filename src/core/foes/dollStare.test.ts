/**
 * Battle pods stare at Minmei dolls (#2582): a pod that is not fighting stops
 * at a window doll it can see, squats and stares until something alerts it,
 * through `stepRun`, under each mind a Regult can have (#2499).
 */
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { allFoes } from '../body/foes';
import { macrossCity } from '../city/levels';
import { windowDolls } from '../city/windowDolls';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createHealth } from '../combat/damage';
import { EXPERIMENTS } from '../experiments';
import { defaultTuning } from '../flight/model';
import { dollMiddle } from '../guardian/reachTargets';
import { ALERT, createAlert, type Alert } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { experimentOf, GENERATIONS, loadGeneration, type Generation } from '../guide/regultLab';
import { faces, roamRules, roamWorld, startRoam, type Quarry, type RoamRules } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import { applyHit, createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { WAVES, type Role } from '../waves/waves';
import { cityWorld } from '../world/city';
import { DOLL_STARE, pickDollStare, raptAlert } from './dollStare';
import { MIEN, squatting } from './mien';
import { PODS } from './pods';

const layout = macrossCity(9);
const world = roamWorld(layout, cityWorld(layout));
const breach = ceilingBreach(layout);
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};
const STAND = 13;

/** A doll in a window on the street that runs along x, and that street's line. */
const doll = windowDolls(layout, { offices: true })[0]!;
const middle = dollMiddle(doll);
const J = world.zs.reduce(
	(best, z, j) => (Math.abs(z - doll.z) < Math.abs(world.zs[best]! - doll.z) ? j : best),
	0
);
const street = world.zs[J]!;
const I = world.xs.findIndex((x) => x > doll.x);

/** Out of its earshot, and out of its sight. */
const FAR = { x: doll.x - 900, y: 200, z: doll.z - 900 };

async function roamFor(mind: Generation): Promise<RoamRules> {
	const roam = { ...roamRules(world, undefined, 1, ALERT), pods: PODS };
	const trial = await loadGeneration(mind);
	return trial ? { ...roam, lab: experimentOf(trial, () => []) } : roam;
}

function rules(roam: RoamRules, over: Partial<RunRules> = {}, player: Vec3 = FAR): RunRules {
	return {
		fly: (state) => ({ ...state, position: player, velocity: { x: 0, y: 0, z: 0 } }),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		arrival: breach,
		lead: leadRoute(breach, boulevardZ(layout, breach)),
		roam,
		waves: WAVES,
		pods: PODS,
		mien: MIEN,
		occluders: world.occluders,
		reach: { targets: () => [], windows: (open) => [doll].filter((d) => open(d)) },
		dollStare: { ...DOLL_STARE, firstMs: 0 },
		...over
	};
}

/** A pod walking up the doll's street toward it, searching for a player it heard further on. */
function pod(roam: RoamRules, role: Role = 'tactical', alert: Partial<Alert> = {}): Lead {
	const position = { x: doll.x - 38, y: STAND, z: street };
	const made = startRoam(
		{
			id: 1,
			travelled: 0,
			position,
			before: position,
			orientation: lookRotation({ x: 1, y: 0, z: 0 }),
			moving: false,
			health: createHealth('grunt'),
			role,
			walker: { stand: STAND, grounded: true, stride: 0, hopMs: 60_000 }
		},
		roam,
		1
	);
	return {
		...made,
		roam: {
			...made.roam!,
			joined: true,
			node: { i: I, j: J },
			from: { i: I - 1, j: J },
			alert: {
				...createAlert(),
				state: 'heard',
				at: { x: doll.x + 260, y: 0, z: street },
				ms: 100,
				...alert
			}
		}
	} as Lead;
}

function start(r: RunRules, foe: Lead, player: Vec3 = FAR): Run {
	const base = createRun(r, 'chase', 150);
	return {
		...base,
		craft: { ...base.craft, position: player },
		lead: foe,
		waves: { ...base.waves!, escorts: [] }
	};
}

const podOf = (run: Run): Lead => allFoes(run)[0]!;
const stares = (f: Lead) => f.mien?.hold === 'peek' && f.mien.dolls?.now?.id === doll.id;

function play(run: Run, r: RunRules, seconds: number, until?: (f: Lead) => boolean): Run[] {
	const out = [run];
	for (let i = 0; i < seconds * 60; i++) {
		run = stepRun(run, still, r).run;
		out.push(run);
		if (until?.(podOf(run))) break;
	}
	return out;
}

/** Whether `foe` stares at the doll at any step of its first `seconds`. */
const falls = (r: RunRules, foe: Lead, seconds = 8): boolean =>
	play(start(r, foe), r, seconds).map(podOf).some(stares);

/** A run played until the pod is down on its haunches, staring. */
function rapt(r: RunRules, foe: Lead): Run {
	const run = play(start(r, foe), r, 12, (f) => stares(f) && f.mien!.pose.crouch >= 3).at(-1)!;
	expect(stares(podOf(run))).toBe(true);
	expect(podOf(run).mien!.pose.crouch).toBe(MIEN.peek.crouch);
	return run;
}

describe('battle pods stare at Minmei dolls (#2582)', () => {
	it('is off until its Experimental switch is on', () => {
		expect(pickDollStare('')).toBeNull();
		expect(pickDollStare('?dollstare=off')).toBeNull();
		expect(pickDollStare('?dollstare=on')).toBe(DOLL_STARE);
		const entry = EXPERIMENTS.find((e) => e.param === 'dollstare');
		expect(entry?.label).toBe('Pods stare at Minmei dolls');
		expect(entry?.options.map((o) => o.value)).toEqual([null, 'on']);
	});

	for (const mind of GENERATIONS)
		it(`a searching pod stops at the window, squats and stares about six seconds, once, its mind on ${mind}`, async () => {
			const r = rules(await roamFor(mind));
			const played = play(start(r, pod(r.roam!)), r, 25).map(podOf);
			expect(!!played[1]!.roam!.trial).toBe(mind !== 'rules');
			const down = played.filter((f) => stares(f) && f.mien!.pose.crouch >= MIEN.peek.crouch);
			expect(down.length / 60).toBeGreaterThan(4.5);
			expect(down.length / 60).toBeLessThan(7);
			for (const f of down) {
				expect(f.position).toEqual(down[0]!.position);
				expect(faces(f.position, f.orientation, middle, DOLL_STARE.square)).toBe(true);
			}
			// Its body tilts one way, then the other, and never jumps between.
			const tilts = down.map((f) => f.curiosity?.tilt ?? 0);
			expect(Math.max(...tilts)).toBeCloseTo(0.21, 5);
			expect(Math.min(...tilts)).toBeCloseTo(-0.21, 5);
			const all = played.map((f) => f.curiosity?.tilt ?? 0);
			for (let i = 1; i < all.length; i++)
				expect(Math.abs(all[i]! - all[i - 1]!)).toBeLessThan(0.04);
			// Once: one stare in all, then up and about its business again.
			const begun = played.filter((f, i) => i > 0 && stares(f) && !stares(played[i - 1]!));
			expect(begun).toHaveLength(1);
			const last = played.at(-1)!;
			expect(last.mien!.dolls!.stared).toEqual([doll.id]);
			expect(squatting(last)).toBe(false);
			expect(last.position).not.toEqual(down[0]!.position);
		});

	it('plays the same twice', async () => {
		const r = rules(await roamFor('rules'));
		const once = () => play(start(r, pod(r.roam!)), r, 10).at(-1)!;
		const first = once();
		expect(podOf(first).mien!.dolls?.stared).toEqual([doll.id]);
		expect(once().lead).toEqual(first.lead);
	});

	it('walks by with the switch off, and carries nothing of it', async () => {
		const roam = await roamFor('rules');
		expect(falls(rules(roam), pod(roam))).toBe(true);
		const r = rules(roam, { dollStare: null });
		for (const f of play(start(r, pod(r.roam!)), r, 8).map(podOf))
			expect(f.mien?.dolls).toBeUndefined();
	});

	it('never stares at a doll it cannot see: behind a wall, or behind its back', async () => {
		const roam = await roamFor('rules');
		expect(falls(rules(roam), pod(roam))).toBe(true);
		// The same doll in a building with no glass to its eyes: a wall is all there is.
		const { glazing, ...solid } = world;
		expect(glazing).toBeDefined();
		const blank: RoamRules = { ...roam, world: solid };
		const walled = rules(blank);
		expect(falls(walled, pod(blank))).toBe(false);
		const r = rules(roam);
		const past = pod(roam);
		const position = { ...past.position, x: doll.x + 25 };
		const away = { ...past, position, before: position };
		expect(falls(r, away, 2)).toBe(false);
	});

	it('fools no officer and no boss', async () => {
		const r = rules(await roamFor('rules'));
		expect(falls(r, pod(r.roam!))).toBe(true);
		for (const role of ['officer', 'boss'] as const)
			expect(falls(r, pod(r.roam!, role))).toBe(false);
	});

	it('does not stop for a doll while it has the player', async () => {
		const r = rules(await roamFor('rules'));
		const foe = pod(r.roam!, 'tactical', { state: 'spotted', sees: true });
		expect(falls(r, pod(r.roam!), 3)).toBe(true);
		expect(falls(r, foe, 3)).toBe(false);
	});

	it('leaves once the doll is taken', async () => {
		const r = rules(await roamFor('rules'));
		const run = rapt(r, pod(r.roam!));
		const next = stepRun({ ...run, collected: [doll.id] }, still, r).run;
		expect(podOf(next).mien!.hold).toBeNull();
	});

	describe('snaps out of it', () => {
		it('at a noise: up quick, turned to it', async () => {
			const roam = await roamFor('rules');
			const run = rapt(rules(roam), pod(roam));
			// The player's machine comes within earshot, behind it.
			const at = { ...podOf(run).position, z: street + (street - doll.z) * 5, y: 40 };
			const loud = rules(roam, {}, at);
			const seen = play(run, loud, 1).map(podOf);
			expect(seen[2]!.mien!.hold).toBe('beat');
			expect(seen.findIndex((f) => !squatting(f))).toBeLessThan(25);
		});

		it('at the sight of the pilot ahead of it, not one sneaking past close behind', async () => {
			const roam = await roamFor('rules');
			const run = rapt(rules(roam), pod(roam));
			const at = podOf(run).position;
			const far = Math.hypot(doll.x - at.x, doll.z - at.z);
			const spots = (off: number) => {
				const x = at.x + ((doll.x - at.x) / far) * off;
				const z = at.z + ((doll.z - at.z) / far) * off;
				const quarry: Quarry = { position: { x, y: 0, z }, afoot: true, forward: null };
				let f = podOf(run);
				for (let i = 0; i < 60; i++) f = raptAlert(f, roam, quarry, STEP_MS);
				return f.roam!.alert!.state === 'spotted';
			};
			expect(spots(9)).toBe(true);
			expect(spots(-9)).toBe(false);
		});

		it('at a hit', async () => {
			const r = rules(await roamFor('rules'));
			const run = rapt(r, pod(r.roam!));
			const hit = applyHit(
				run,
				{
					victim: { kind: 'foe', id: 1 },
					damage: 0.5,
					shooter: { x: doll.x, y: 8, z: street + 90 }
				},
				r
			).run;
			expect(stares(podOf(hit))).toBe(false);
			const next = stepRun(hit, still, r).run;
			expect(podOf(next).mien!.squat?.startled).toBe(true);
			expect(stares(podOf(next))).toBe(false);
		});
	});
});
