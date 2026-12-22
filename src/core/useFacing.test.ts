import { describe, expect, it } from 'vitest';
import { ceilingBreach } from './arrival/ceiling';
import { BEACON, type BeaconSite, type RoofPart } from './beacon/beacon';
import { CASSETTE } from './cassette/cassette';
import type { CassetteSites, Shop } from './cassette/sites';
import { cityLayout } from './city/layout';
import { defaultGrazeTuning, type Graze } from './collision/graze';
import { box } from './collision/proxy';
import { defaultShieldTuning } from './collision/shield';
import { DEATH } from './death/death';
import { REPAIR, type Rack } from './depot/repair';
import { HOLDS } from './hold/hold';
import { createArcadeModel } from './flight/arcade';
import { defaultTuning } from './flight/model';
import { defaultGuardianTuning, stepGuardian } from './guardian/guardian';
import { boulevardZ, leadRoute } from './guide/route';
import { HAND } from './hand/hand';
import type { Vec3 } from './math';
import { METERS } from './meters/meters';
import { defaultMissionTuning, lookRotation } from './mission/sequencer';
import * as onFootCode from './onfoot';
import { PILOT, USE_FACING } from './onfoot';
import {
	createRun,
	useOffer,
	stepRun,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from './run';
import { STEP_MS } from './loop';

/**
 * Facing what you use (#1175): every Use on foot that acts on a thing beside
 * the pilot shows its prompt (core/run useOffer) and acts on the press only
 * while the pilot faces the thing. Each kind: in reach facing away, no prompt
 * and the press does nothing; turned to face it, the prompt and the press.
 * The classic tram's boarding: core/onfoot/tram.test.ts.
 */
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

const shop = (building: number, at: Vec3): Shop => ({
	building,
	door: {
		a: [at.x - 1, at.z + 2.6],
		b: [at.x + 1, at.z + 2.6],
		out: [0, 1],
		y0: 0,
		y1: 2.4,
		shop: true,
		street: true
	},
	at,
	out: { x: 0, z: 1 },
	sign: 'RADIO',
	top: 0.758,
	yaw: 0
});
const sites: CassetteSites = {
	stores: [shop(1, { x: 20, y: 0, z: boulevard - 30 })],
	stereos: [shop(2, { x: 60, y: 0, z: boulevard - 30 })]
};
const racks: Rack[] = [{ building: 3, at: { x: 40, y: 0, z: boulevard - 20 } }];
const roof: RoofPart = {
	building: 9,
	x0: 100,
	x1: 140,
	z0: boulevard - 60,
	z1: boulevard - 20,
	y0: 0,
	y1: 20
};
const block = box(
	{ x: (roof.x0 + roof.x1) / 2, y: 10, z: (roof.z0 + roof.z1) / 2 },
	{ x: 20, y: 10, z: 20 }
);
const shelf: BeaconSite = { building: 4, at: { x: 80, y: 0, z: boulevard - 30 }, yaw: 0 };
const post = { from: { x: 520, y: 0, z: boulevard }, post: { x: 478, y: 0, z: boulevard } };

const facingRules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: breach,
	lead: route,
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: {
		tuning: PILOT,
		world: { near: () => [street, block] },
		code: onFootCode,
		facing: USE_FACING
	},
	shield: defaultShieldTuning,
	death: DEATH,
	meters: METERS,
	cassette: { sites, tops: () => 0, tuning: { ...CASSETTE, leadMs: 0 } },
	repair: { racks, tuning: REPAIR },
	hand: { tuning: HAND },
	beacon: { site: shelf, roofs: [roof], post: () => post, tuning: BEACON }
};
/** No facing rule: reach alone, as before #1175. */
const reachOnly: RunRules = { ...facingRules, foot: { ...facingRules.foot!, facing: null } };

/** The Veritech parked in Guardian on the boulevard, nose to +x; `hits` on its hull. */
function parked(rules = facingRules, hits = 0): Run {
	const run = createRun(rules, 'chase', 150);
	const craft = {
		position: { x: 0, y: defaultGuardianTuning.parkFootHeight, z: boulevard + 8 },
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		speed: 0
	};
	return {
		...run,
		arrival: { ...run.arrival!, phase: 'flight' },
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
		foot: onFootCode.createPilot({ x: 0, y: 0, z: boulevard + 8 + 4.4 }, Math.PI),
		footBefore: null,
		lead: null,
		death: { hits, hitAt: 0, mia: null }
	} as Run;
}

/** The pilot standing at `p`, looking along `heading` (0: +z). */
const at = (run: Run, p: Vec3, heading: number): Run => ({
	...run,
	foot: onFootCode.createPilot(p, heading)
});

/** One step: the Use pressed if `press`, held if `held`. */
function step(run: Run, { press = false, held = false } = {}, rules = facingRules): RunStep {
	const input: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		exit: () => press,
		exitHeld: () => held,
		exitTap: () => false,
		drop: () => false,
		foot: () => onFootCode.STAND_STILL
	};
	return stepRun(run, input, rules);
}

/** A metre short of `thing` on -z: heading 0 faces it, π turns the back to it. */
const before = (thing: Vec3): Vec3 => ({ x: thing.x, y: 0, z: thing.z - 1 });
const FACE = 0;
const AWAY = Math.PI;

/** Beside the Veritech, on its +z side, 2 m off its hull: facing it is heading π. */
const beside: Vec3 = { x: 0, y: 0, z: boulevard + 8 + 4.4 };

describe('the Use acts only on what the pilot faces (#1175)', () => {
	it('Get in: no prompt and no boarding facing away; turned to it, both', () => {
		const away = at(parked(), beside, 0);
		expect(useOffer(away, facingRules)).toBeNull();
		expect(step(away, { press: true }).foot?.boarded).toBeFalsy();
		const facing = at(parked(), beside, Math.PI);
		expect(useOffer(facing, facingRules)).toBe('in');
		expect(step(facing, { press: true }).foot?.boarded).toBe(true);
		// Looking along the hull, it is still in front.
		const along = at(parked(), beside, Math.PI / 2);
		expect(useOffer(along, facingRules)).toBe('in');
	});

	it('Repair: no prompt and no hold facing away; turned to it, the hold repairs', () => {
		const kit = (run: Run): Run => ({ ...run, repair: { ...run.repair!, toolkit: true } });
		let away = kit(at(parked(facingRules, 2), beside, 0));
		expect(useOffer(away, facingRules)).toBeNull();
		for (let k = 0; k < (HOLDS.repair + 500) / STEP_MS; k++) away = step(away, { held: true }).run;
		expect(away.repair!.heldMs).toBe(0);
		expect(away.death.hits).toBe(2);
		let facing = kit(at(parked(facingRules, 2), beside, Math.PI));
		expect(useOffer(facing, facingRules)).toBe('inRepair');
		for (let k = 0; k < (HOLDS.repair + 500) / STEP_MS; k++)
			facing = step(facing, { held: true }).run;
		expect(facing.death.hits).toBe(0);
	});

	it('Take repair kit: only facing the rack', () => {
		const away = at(parked(), before(racks[0]!.at), AWAY);
		expect(useOffer(away, facingRules)).toBeNull();
		expect(step(away, { press: true }).run.repair!.toolkit).toBe(false);
		const facing = at(parked(), before(racks[0]!.at), FACE);
		expect(useOffer(facing, facingRules)).toBe('kit');
		expect(step(facing, { press: true }).run.repair!.toolkit).toBe(true);
	});

	it('Take disc and Play disc: only facing the shelf, and the stereo', () => {
		const away = at(parked(), before(sites.stores[0]!.at), AWAY);
		expect(useOffer(away, facingRules)).toBeNull();
		expect(step(away, { press: true }).run.cassette!.phase).toBe('shelf');
		const facing = at(parked(), before(sites.stores[0]!.at), FACE);
		expect(useOffer(facing, facingRules)).toBe('take');
		const carried = step(facing, { press: true }).run;
		expect(carried.cassette!.phase).toBe('carried');
		const playAway = at(carried, before(sites.stereos[0]!.at), AWAY);
		expect(useOffer(playAway, facingRules)).toBeNull();
		expect(step(playAway, { press: true }).run.cassette!.phase).toBe('carried');
		const play = at(carried, before(sites.stereos[0]!.at), FACE);
		expect(useOffer(play, facingRules)).toBe('play');
		expect(step(play, { press: true }).run.cassette!.phase).toBe('playing');
	});

	it('Pick up, and the swap with the hand full: only facing the item', () => {
		const lying = { x: 200, y: 0, z: boulevard - 40 };
		const kit = {
			id: 0,
			item: { kind: 'kit' as const, heldMs: 0, rack: 3 },
			at: lying,
			yaw: 0,
			downAt: 0
		};
		const withKit = (run: Run): Run => ({ ...run, hand: { dropped: [kit], next: 1 } });
		const away = withKit(at(parked(), before(lying), AWAY));
		expect(useOffer(away, facingRules)).toBeNull();
		expect(step(away, { press: true }).run.repair!.toolkit).toBe(false);
		const facing = withKit(at(parked(), before(lying), FACE));
		expect(useOffer(facing, facingRules)).toBe('pick');
		expect(step(facing, { press: true }).run.repair!.toolkit).toBe(true);
		// The hand full (the tape carried): the swap (#1254) only facing it too.
		const full = (run: Run): Run => ({
			...run,
			cassette: { ...run.cassette!, phase: 'carried' }
		});
		expect(useOffer(full(away), facingRules)).toBeNull();
		expect(useOffer(full(facing), facingRules)).toBe('pick');
	});

	it('picks the item in front over a nearer one behind', () => {
		const p = { x: 200, y: 0, z: boulevard - 40 };
		const item = (id: number, z: number, kind: 'kit' | 'tape') => ({
			id,
			item: kind === 'kit' ? { kind, heldMs: 0, rack: 3 } : { kind },
			at: { ...p, z: p.z + z },
			yaw: 0,
			downAt: 0
		});
		// The tape lies 1.2 m behind, the kit 1.5 m in front (one at the feet counts as faced).
		const run: Run = {
			...at(parked(), p, FACE),
			cassette: { ...parked().cassette!, phase: 'dropped' },
			hand: { dropped: [item(0, -1.2, 'tape'), item(1, 1.5, 'kit')], next: 2 }
		} as Run;
		const s = step(run, { press: true });
		expect(s.hand).toEqual({ picked: 'kit' });
		expect(s.run.hand!.dropped.map((d) => d.item.kind)).toEqual(['tape']);
	});

	it('Take beacon: only facing its shelf; planting faces nothing', () => {
		const away = at(parked(), before(shelf.at), AWAY);
		expect(useOffer(away, facingRules)).toBeNull();
		expect(step(away, { press: true }).run.beacon!.phase).toBe('shelf');
		const facing = at(parked(), before(shelf.at), FACE);
		expect(useOffer(facing, facingRules)).toBe('beacon');
		const carried = step(facing, { press: true }).run;
		expect(carried.beacon!.phase).toBe('carried');
		// On the roof, any way the pilot looks.
		for (const heading of [0, Math.PI / 2, Math.PI])
			expect(
				useOffer(at(carried, { x: 120, y: 20, z: boulevard - 40 }, heading), facingRules)
			).toBe('plant');
	});

	it('with no facing rule: reach alone, facing away or not, as before', () => {
		expect(useOffer(at(parked(reachOnly), beside, 0), reachOnly)).toBe('in');
		expect(useOffer(at(parked(reachOnly), before(racks[0]!.at), AWAY), reachOnly)).toBe('kit');
		expect(useOffer(at(parked(reachOnly), before(sites.stores[0]!.at), AWAY), reachOnly)).toBe(
			'take'
		);
		expect(useOffer(at(parked(reachOnly), before(shelf.at), AWAY), reachOnly)).toBe('beacon');
		const away = at(parked(reachOnly), beside, 0);
		expect(step(away, { press: true }, reachOnly).foot?.boarded).toBe(true);
	});
});
