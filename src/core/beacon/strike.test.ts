// #1098: the Destroid strike brings down the marked foes it lands on, every
// kind, wherever it stands: a battle pod on the street or on a roof, the
// officer's pod, the boss's power armour in the air. And the cutscene shows
// it: each hit and each kill is reported as any weapon's are.
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { createHealth, type Tier } from '../combat/damage';
import { armFoe, FOE_SHIELDS, type FoeShieldTuning } from '../combat/foeShield';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { defaultShieldTuning } from '../collision/shield';
import { DEATH } from '../death/death';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { FOE_LOOKS, foeModel, PODS } from '../foes/pods';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import type { Lead } from '../guide/lead';
import { allFoes, slotOf } from '../body/foes';
import { HAND } from '../hand/hand';
import type { Vec3 } from '../math';
import { buildPath } from '../mission/path';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { BEACON, headingTo, MUZZLES, mountAt, type BeaconSite, type RoofPart } from './beacon';
import { DESTROID_CUT, strikePose } from './cutscene';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const roof: RoofPart = {
	building: 9,
	x0: 100,
	x1: 140,
	z0: boulevard - 60,
	z1: boulevard - 20,
	y0: 0,
	y1: 20
};
const site: BeaconSite = { building: 1, at: { x: 20, y: 0, z: boulevard - 30 }, yaw: 0 };
const onRoof = { x: 120, y: 20, z: boulevard - 40 };
const hatch = { at: { x: onRoof.x + 520, y: 0, z: boulevard }, yaw: Math.PI / 2 };

/** A foe this far out from the beacon on plan: inside its marks, past its safe ring, apart from the rest. */
const OUT = 110;
const around = (k: number): { x: number; z: number } => ({
	x: onRoof.x + Math.cos((k * Math.PI) / 2) * OUT,
	z: onRoof.z + Math.sin((k * Math.PI) / 2) * OUT
});

/** The rules with the battle pods dressing the roles, the lead held where it stands. */
function rulesFor(lead: Vec3, cut: boolean, foeShields?: FoeShieldTuning): RunRules {
	return {
		...(foeShields ? { foeShields } : {}),
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		arrival: breach,
		lead: buildPath([lead, { ...lead, x: lead.x + 1e-3 }]),
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: () => ({ origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 1 } })
		},
		foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
		shield: defaultShieldTuning,
		death: DEATH,
		hand: { tuning: HAND },
		pods: PODS,
		beacon: {
			site,
			roofs: [roof],
			post: () => ({ from: { ...hatch.at, x: hatch.at.x + 42 }, post: hatch.at }),
			tuning: BEACON,
			cut: cut ? { hatch: () => hatch, tuning: DESTROID_CUT } : null
		}
	};
}

/** A foe of `role` at `tier`: a walker on a floor `ground` m up, or (`air`) its power armour flying `air` m up. */
interface FoeCase {
	readonly name: string;
	readonly role: 'tactical' | 'officer' | 'boss';
	readonly tier: Tier;
	/** A walker's floor (m): the street, or a roof. */
	readonly ground?: number;
	/** Flying this high (m): the power armour. */
	readonly air?: number;
}

function foeOf(c: FoeCase, k: number, template: Lead, spot = around): Lead {
	const model = foeModel(c.role, PODS);
	const stand = FOE_LOOKS[model].stand;
	const plan = spot(k);
	const y = stand === null ? (c.air ?? 40) : (c.ground ?? 0) + stand;
	const position = { x: plan.x, y, z: plan.z };
	return {
		...template,
		role: c.role,
		health: createHealth(c.tier),
		position,
		before: position,
		roam: null,
		drop: null,
		travelled: 1,
		walker:
			stand === null
				? null
				: { stand, grounded: true, stride: 0, hopMs: 1e9, ground: c.ground ?? 0 }
	};
}

const inputOf = (press = false): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	exit: () => press,
	drop: () => false,
	foot: () => onFootCode.STAND_STILL
});

/** The pilot on the roof, beacon in hand, the foes placed: planted, and played to the end. */
function strike(
	cases: readonly FoeCase[],
	cut = true,
	spot = around,
	/** The foes' shields (#1560): on, every foe armed before the volley. */
	foeShields?: FoeShieldTuning
) {
	const placed = (template: Lead) =>
		cases.map((c, k) => {
			const foe = foeOf(c, k, template, spot);
			return foeShields ? armFoe(foe, foeShields) : foe;
		});
	const probe = createRun(rulesFor(onRoof, cut), 'chase', 150);
	const foes = placed(probe.lead!);
	const rules = rulesFor(foes[0]!.position, cut, foeShields);
	const run0 = createRun(rules, 'chase', 150);
	const craft = {
		position: { x: 0, y: defaultGuardianTuning.parkFootHeight, z: boulevard + 8 },
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		speed: 0
	};
	let run: Run = {
		...run0,
		arrival: { ...run0.arrival!, phase: 'flight' },
		craft,
		craftBefore: craft,
		mode: {
			form: 'guardian',
			progress: 1,
			stand: 0,
			vy: 0,
			grounded: true,
			stride: 0,
			gait: 0,
			park: 1,
			canopy: 1
		},
		foot: onFootCode.createPilot(onRoof, 0),
		footBefore: null,
		death: { hits: 0, hitAt: 0, mia: null },
		beacon: { ...run0.beacon!, phase: 'carried' }
	} as Run;
	// Planted on the roof with the Use's short hold (#1868); then the foes stand where the case puts them.
	run = stepRun(run, inputOf(true), rules).run;
	for (let i = 0; i < 60 && run.beacon!.phase !== 'planted'; i++)
		run = stepRun(run, { ...inputOf(), exitHeld: () => true }, rules).run;
	expect(run.beacon!.phase).toBe('planted');
	run = {
		...run,
		lead: foes[0]!,
		waves: { index: 0, phase: 'fighting', phaseMs: 0, escorts: foes.slice(1) }
	};
	const downs = new Set<number>();
	const hits = new Set<number>();
	let marked: readonly number[] = [];
	// The Monster's heading the step it fires, and every round's launch point beside its muzzles then (#1282).
	let firedYaw: number | null = null;
	let fired = false;
	const landed: Vec3[] = [];
	const launches: { from: Vec3; muzzles: Vec3[] }[] = [];
	for (let i = 0; i < 6000 && run.beacon!.phase === 'planted'; i++) {
		const s = stepRun(run, inputOf(), rules);
		const b = s.run.beacon!;
		const pose = b.strike && strikePose(b.strike, b.planted!.at, s.run.clock, DESTROID_CUT, BEACON);
		landed.push(...(s.beacon?.landed ?? []));
		if (s.beacon?.fired) {
			fired = true;
			// By slot, for the cases: the marks are ids (#1540).
			marked = b.marked.map((id) => slotOf(allFoes(s.run), id));
			firedYaw = pose?.yaw ?? null;
		}
		for (const from of s.beacon?.launched ?? [])
			if (pose)
				launches.push({
					from,
					muzzles: [...MUZZLES.cannons, ...MUZZLES.arms].map((m) => mountAt(pose.at, pose.yaw, m))
				});
		for (const e of s.events ?? []) {
			// By slot before the step, as the cases list them: events carry ids (#1540).
			if (e.kind === 'down') downs.add(slotOf(allFoes(run), e.who.foe));
			if (e.kind === 'hit') hits.add(slotOf(allFoes(run), e.who.foe));
		}
		run = s.run;
	}
	expect(run.beacon!.phase).toBe('spent');
	const after = [run.lead, ...(run.waves?.escorts ?? [])];
	return { after, marked, downs, hits, before: foes, firedYaw, launches, fired, landed };
}

const POD: FoeCase = {
	name: 'a tactical pod (Regult) on the street',
	role: 'tactical',
	tier: 'grunt'
};
const OFFICER: FoeCase = {
	name: "the officer's pod (Glaug) on the street",
	role: 'officer',
	tier: 'heavy'
};
const BOSS: FoeCase = {
	name: "the boss's power armour (Queadluun-Rau) flying 60 m up",
	role: 'boss',
	tier: 'leader',
	air: 60
};
const ROOFTOP: FoeCase = {
	name: 'a tactical pod on a 45 m roof',
	role: 'tactical',
	tier: 'grunt',
	ground: 45
};
const ROOF_OFFICER: FoeCase = {
	name: "the officer's pod on a 45 m roof",
	role: 'officer',
	tier: 'heavy',
	ground: 45
};

describe('the Destroid strike brings down the marked (#1098)', () => {
	for (const c of [POD, OFFICER, BOSS, ROOFTOP, ROOF_OFFICER])
		it(`${c.name}: marked, struck, down, and its fall reported`, () => {
			const { after, marked, downs, hits } = strike([c]);
			expect(marked).toEqual([0]);
			expect(after[0]!.health.left).toBe(0);
			expect(hits.has(0)).toBe(true);
			expect(downs.has(0)).toBe(true);
		});

	it('a whole wave of every kind at once: every one down, every fall reported', () => {
		const wave = [BOSS, OFFICER, POD, ROOFTOP];
		const { after, marked, downs } = strike(wave);
		expect([...marked].sort()).toEqual([0, 1, 2, 3]);
		after.forEach((f, k) => expect(f?.health.left, wave[k]!.name).toBe(0));
		expect([...downs].sort()).toEqual([0, 1, 2, 3]);
	});

	it('the walk-out strike (`?destroidcut=off`) brings them down as the cut does', () => {
		const wave = [BOSS, OFFICER, ROOFTOP];
		const { after, downs } = strike(wave, false);
		after.forEach((f, k) => expect(f?.health.left, wave[k]!.name).toBe(0));
		expect([...downs].sort()).toEqual([0, 1, 2]);
	});
});

describe('the Destroid faces and fires at the marked, from its barrels (#1282)', () => {
	// A foe well off the line from the Destroid to the beacon: facing the beacon misses it by far.
	const aside = () => ({ x: onRoof.x - 60, z: onRoof.z + 150 });
	const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
	for (const cut of [true, false])
		it(`${cut ? 'the cutscene' : 'the walk-out strike'}: faces the foe when it fires, every round from a muzzle`, () => {
			const { marked, firedYaw, launches, before } = strike([POD], cut, aside);
			expect(marked).toEqual([0]);
			// Both strikes fire from the hatch here: the walk-out's post is the hatch's spot.
			const post = hatch.at;
			const foe = before[0]!.position;
			const toFoe = headingTo(post, foe);
			const toBeacon = headingTo(post, onRoof);
			expect(turn(toFoe, toBeacon)).toBeGreaterThan(0.2);
			expect(turn(firedYaw!, toFoe)).toBeLessThan(0.08);
			expect(turn(firedYaw!, toBeacon)).toBeGreaterThan(0.12);
			expect(launches.length).toBeGreaterThan(0);
			for (const { from, muzzles } of launches)
				expect(
					Math.min(...muzzles.map((m) => Math.hypot(m.x - from.x, m.y - from.y, m.z - from.z)))
				).toBeLessThan(1e-6);
		});
});

describe('it fires only at Zentraedi, never the player’s zone (#1282, pass 2)', () => {
	const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
		Math.hypot(a.x - b.x, a.z - b.z);
	const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
	// Past the beacon's marks, off the line from the hatch to it: the case David saw shell his roof.
	const beyond = () => ({ x: onRoof.x - 120, z: onRoof.z + 280 });
	// Out of the Destroid's range altogether.
	const gone = () => ({ x: hatch.at.x + BEACON.range + 50, z: hatch.at.z });

	for (const cut of [true, false]) {
		const name = cut ? 'the cutscene' : 'the walk-out strike';
		it(`${name}: a foe beyond the marks is its target, every round round it and off the roof`, () => {
			const { marked, firedYaw, before, landed, after } = strike([POD], cut, beyond);
			const foe = before[0]!.position;
			expect(flat(foe, onRoof)).toBeGreaterThan(BEACON.markRadius);
			expect(marked).toEqual([0]);
			expect(turn(firedYaw!, headingTo(hatch.at, foe))).toBeLessThan(0.08);
			expect(turn(firedYaw!, headingTo(hatch.at, onRoof))).toBeGreaterThan(0.12);
			expect(landed.length).toBeGreaterThan(0);
			for (const at of landed) {
				expect(flat(at, onRoof)).toBeGreaterThanOrEqual(BEACON.safe - 1e-6);
				expect(flat(at, foe)).toBeLessThanOrEqual(BEACON.spread + 1e-6);
			}
			expect(after[0]!.health.left).toBe(0);
		});

		it(`${name}: with no foe in range it holds fire, lands nothing, and the beacon is spent`, () => {
			const { marked, fired, landed, launches, after } = strike([POD], cut, gone);
			expect(fired).toBe(false);
			expect(marked).toEqual([]);
			expect(launches).toEqual([]);
			expect(landed).toEqual([]);
			expect(after[0]!.health.left).toBeGreaterThan(0);
		});
	}
});

describe('its shells meet the foes\u2019 shields first (#1560)', () => {
	for (const cut of [true, false])
		it(`${cut ? 'the cutscene' : 'the walk-out strike'}: the shield takes the blast and flares before the hull`, () => {
			const { before, after } = strike([POD], cut, around, FOE_SHIELDS);
			expect(before[0]!.shield?.spent).toBe(0);
			// The shield absorbed: it was struck (spent, flared), as under any other weapon.
			expect(after[0]!.shield!.spent).toBeGreaterThan(0);
			expect(after[0]!.shield!.hitAt).toBeGreaterThan(0);
		});

	it('its flare faces a shell that burst on it, never the Guardian parked on the boulevard (#1978)', () => {
		const { after, landed } = strike([POD], true, around, FOE_SHIELDS);
		const foe = after[0]!;
		const d = foe.shield!.direction;
		const toward = (v: Vec3) => {
			const x = v.x - foe.position.x;
			const y = v.y - foe.position.y;
			const z = v.z - foe.position.z;
			const n = Math.hypot(x, y, z);
			return (d.x * x + d.y * y + d.z * z) / n;
		};
		expect(Math.max(...landed.map(toward))).toBeGreaterThan(0.999);
		const parked = { x: 0, y: defaultGuardianTuning.parkFootHeight, z: boulevard + 8 };
		expect(toward(parked)).toBeLessThan(0.99);
	});
});
