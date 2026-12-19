import { describe, expect, it } from 'vitest';
import { strideFall } from '../body/gait';
import { cityWorld } from '../world/city';
import { cityLayout } from '../city/layout';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { EXPERIMENTS } from '../experiments';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry } from '../guide/roam';
import { SLOTS } from '../waves/waves';
import {
	asWalker,
	FOE_LOOKS,
	FOE_MODELS,
	foeModel,
	gaitPose,
	intruderModel,
	pickPods,
	PODS,
	airborne,
	podVoice,
	type FoeModelId
} from './pods';
import { intruderFalloff, INTRUDER_GAIN } from '../audio/intruder';
import { createBoss, type BossFeet } from './bossMoves';

const layout = cityLayout(7);
const world = roamWorld(layout, cityWorld(layout));
const rules = roamRules(world);

function foe(at: { x: number; y: number; z: number }, role = SLOTS.tactical.role): Lead {
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: true,
		health: createHealth('grunt'),
		role
	};
}

/** A pilot far off and indoors: nothing to hunt, so it wanders. */
const far: Quarry = { position: { x: 5000, y: 4, z: 5000 }, afoot: true, forward: null };

describe('the battle pods (#448)', () => {
	it('are standard (#619): on by default, ?pods=off the kill switch, no Experimental toggle', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'pods')).toBe(false);
		expect(pickPods('')).toBe(PODS);
		expect(pickPods('?pods=on')).toBe(PODS);
		expect(pickPods('?pods=off')).toBeNull();
		expect(pickPods('?pods=0')).toBeNull();
	});

	it("dress each role by a table: the pods for the fodder and officers, Miriya's Queadluun-Rau for the boss", () => {
		expect(foeModel('tactical', PODS)).toBe('regult');
		expect(foeModel('officer', PODS)).toBe('glaug');
		expect(foeModel('boss', PODS)).toBe('miriya');
		// The Armour option is gone (#1485): no URL word dresses the boss as the power armour.
		expect(EXPERIMENTS.some((e) => e.param === 'boss')).toBe(false);
		expect(pickPods('?boss=armour')).toBe(PODS);
		expect(pickPods('?boss=armour&glaughop=off')).toMatchObject({
			boosters: false,
			models: { boss: 'miriya' }
		});
		// The intruder you chase and follow in is the first wave's: a tactical pod.
		expect(intruderModel(PODS)).toBe(FOE_MODELS.tactical);
		// Off, every foe is today's.
		for (const role of ['tactical', 'officer', 'boss'] as const)
			expect(foeModel(role, null)).toBe('queadluun');
		expect(intruderModel(null)).toBe('queadluun');
	});

	it('make walkers of the pods only', () => {
		const at = { x: world.xs[3]!, y: 52, z: world.zs[3]! };
		expect(asWalker(foe(at), PODS).walker?.stand).toBe(FOE_LOOKS.regult.stand);
		expect(asWalker(foe(at, 'officer'), PODS).walker?.stand).toBe(FOE_LOOKS.glaug.stand);
		expect(asWalker(foe(at, 'boss'), PODS).walker).toBeUndefined();
		expect(asWalker(foe(at), null).walker).toBeUndefined();
	});

	it('come down onto the street and walk it, upright, jumping now and then', () => {
		const at = { x: world.xs[3]!, y: 52, z: world.zs[3]! };
		let l = asWalker(startRoam(foe(at), rules), PODS);
		const stand = l.walker!.stand;
		let steps = 0;
		let lands = 0;
		let jumps = 0;
		let pushes = 0;
		let wasGrounded = false;
		let highest = 0;
		for (let k = 0; k < Math.round(60000 / STEP_MS); k++) {
			const w0 = l.walker;
			const out = stepRoam(l, rules, far, STEP_MS);
			l = out.lead;
			const fell = strideFall(w0, l.walker);
			if (fell === 'step') steps++;
			if (fell === 'land') lands++;
			// The push off is said, for its thrusters' sound (#728).
			if (out.jumped) pushes++;
			const grounded = l.walker!.grounded;
			if (wasGrounded && !grounded) jumps++;
			wasGrounded = grounded;
			// Never below its legs, never up at the power armour's 52 m once down.
			expect(l.position.y).toBeGreaterThanOrEqual(stand - 1e-6);
			if (k > 200) highest = Math.max(highest, l.position.y);
			// Upright: it turns about +y only.
			expect(Math.abs(l.orientation.x) + Math.abs(l.orientation.z)).toBeLessThan(1e-6);
		}
		expect(steps).toBeGreaterThan(10);
		expect(jumps).toBeGreaterThan(1);
		expect(pushes).toBe(jumps);
		expect(lands).toBeGreaterThan(jumps - 1);
		expect(highest).toBeLessThan(stand + 20);
	});

	it('bob as they walk, and hold still in the air', () => {
		const walker = { stand: 13, grounded: true, stride: 4.5, hopMs: 0 };
		expect(gaitPose(walker).lift).toBeGreaterThan(0.5);
		expect(gaitPose({ ...walker, grounded: false })).toEqual({ lift: 0, roll: 0 });
		expect(gaitPose(null)).toEqual({ lift: 0, roll: 0 });
	});
});

describe('the Male Power Armor (#2047)', () => {
	it("is a look over a tactical pod's role: its own model, the pod's walker, nothing with the pods off", () => {
		const at = { x: world.xs[3]!, y: 52, z: world.zs[3]! };
		const suit: Lead = { ...foe(at), look: 'battlesuit' };
		expect(foeModel(suit, PODS)).toBe('battlesuit');
		expect(foeModel(foe(at), PODS)).toBe('regult');
		expect(foeModel({ role: 'tactical', look: 'battlesuit' }, null)).toBe('queadluun');
		expect(FOE_LOOKS.battlesuit.source).toEqual({ kind: 'kit', item: 'battlesuit' });
		const walker = asWalker(suit, PODS).walker!;
		expect(walker.stand).toBe(FOE_LOOKS.battlesuit.stand);
		// The pod's hop: no boosters of its own, never earthbound.
		expect(walker.boosters).toBeUndefined();
		expect(walker.earthbound).toBeUndefined();
	});

	it('is in Options > Experimental, on by default, Off its kill switch', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'sdfoes')!;
		expect(entry.issue).toBe(2047);
		expect(entry.options.map((o) => o.value)).toEqual([null, 'off']);
	});
});

describe('the flight loop only plays in the air (#1865)', () => {
	const full = INTRUDER_GAIN * intruderFalloff(30);
	const heard = { gain: full, pan: 0 };
	const walker = (grounded: boolean) => ({ stand: 13, grounded, stride: 0, hopMs: 0 });
	const boss = (feet: BossFeet) => ({ ...createBoss(1), feet });
	const models = Object.keys(FOE_LOOKS) as FoeModelId[];
	const engine = (model: FoeModelId) => FOE_LOOKS[model].voice.engine;

	it('reads the air from the core record: a walker grounded or the boss afoot is on its feet', () => {
		expect(airborne({ walker: walker(true) })).toBe(0);
		expect(airborne({ walker: walker(false) })).toBe(1);
		expect(airborne({ boss: boss('afoot') })).toBe(0);
		for (const feet of ['air', 'landing', 'lifting'] as const)
			expect(airborne({ boss: boss(feet) })).toBe(1);
		expect(airborne({})).toBe(1);
	});

	it('is silent on its feet, for every model, the boss (no walker) included', () => {
		for (const model of models) {
			expect(podVoice(heard, { walker: walker(true) }, model).gain).toBe(0);
			expect(podVoice(heard, { boss: boss('afoot') }, model).gain).toBe(0);
		}
		// The Queadluun-Rau kinds (#1834, #1831): no walker in play, so only the boss's feet say it.
		expect(podVoice(heard, { walker: null, boss: boss('afoot') }, 'miriya').gain).toBe(0);
		expect(podVoice(heard, { walker: null, boss: boss('afoot') }, 'queadluun').gain).toBe(0);
	});

	it('is the full falloff in the air: flying, jumping, landing or lifting', () => {
		for (const model of models) {
			const loud = full * engine(model);
			expect(podVoice(heard, { walker: walker(false) }, model).gain).toBeCloseTo(loud, 9);
			expect(podVoice(heard, {}, model).gain).toBeCloseTo(loud, 9);
			for (const feet of ['air', 'landing', 'lifting'] as const)
				expect(podVoice(heard, { boss: boss(feet) }, model).gain).toBeCloseTo(loud, 9);
		}
	});
});
