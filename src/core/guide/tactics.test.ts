import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { depotsOf, withDepots } from '../depot/depots';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { ALERT, clearLine, createAlert, noises, type Alert } from './alert';
import type { Lead } from './lead';
import {
	nearestNode,
	roamRules,
	roamWorld,
	shelterOf,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from './roam';
import {
	TACTICS,
	ambushPost,
	certaintyOf,
	command,
	createTactic,
	doorOf,
	stepTactic,
	sweepLanes,
	tacticsEnabled,
	toRect,
	type TacticInput
} from './tactics';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
const rules: RoamRules = { ...roamRules(world, undefined, null, ALERT), learned: null };

/** A building of fair size near the middle, a street door on its -x side, and the street before it. */
const k = world.buildings.findIndex((b, i) => {
	const { lot } = b;
	const w = lot.x1 - lot.x0;
	const d = lot.z1 - lot.z0;
	if (w < 25 || d < 25 || b.top < 20 || b.top > 120) return false;
	// Its -x wall fronts a street.
	const street = world.xs.some((x, j) => Math.abs(x + world.xw[j]! / 2 - lot.x0) < 10);
	const out = { x: lot.x0 - 4, y: 0, z: (lot.z0 + lot.z1) / 2 };
	return (
		street &&
		Math.abs(lot.x0 - world.xs[Math.floor(world.xs.length / 2)]!) < 400 &&
		shelterOf(world, out) === -1 &&
		shelterOf(world, { x: (lot.x0 + lot.x1) / 2, y: 1, z: (lot.z0 + lot.z1) / 2 }) === i &&
		ambushPost(world, doorOf(lot, out)) !== null
	);
});
const building = world.buildings[k]!;
const lot = building.lot;
const midZ = (lot.z0 + lot.z1) / 2;
/** Just outside its -x wall, in the street, and inside on the ground floor. */
const outside = { x: lot.x0 - 4, y: 0, z: midZ };
const inside = { x: (lot.x0 + lot.x1) / 2, y: 1, z: midZ };
const door = doorOf(lot, outside);

const afoot = (
	position: { x: number; y: number; z: number },
	extra: Partial<Quarry> = {}
): Quarry => ({
	position,
	afoot: true,
	forward: null,
	...extra
});
const spotted = (at: { x: number; y: number; z: number }, sees: boolean): Alert => ({
	...createAlert(),
	state: 'spotted',
	at,
	sees
});
const input = (
	role: Role,
	quarry: Quarry,
	alert: Alert | undefined,
	extra: Partial<TacticInput> = {}
): TacticInput => ({
	role,
	world,
	eye: { x: outside.x - 60, y: 10, z: outside.z },
	quarry,
	alert,
	raised: null,
	ear: 1,
	dtMs: STEP_MS,
	...extra
});
/** The foe sees the pilot outside the door, then the pilot goes in: its tactic after. */
function sawGoIn(role: Role) {
	const tactic = stepTactic(
		createTactic(),
		input(role, afoot(outside), spotted(outside, true))
	).tactic;
	return stepTactic(tactic, input(role, afoot(inside), spotted(outside, false)));
}

function foe(
	role: Role,
	position: { x: number; y: number; z: number },
	face = { x: 0, y: 0, z: 1 }
): Lead {
	return startRoam(
		{
			travelled: 0,
			position,
			before: position,
			orientation: lookRotation(face),
			moving: true,
			health: createHealth(role === 'tactical' ? 'grunt' : role === 'boss' ? 'leader' : 'heavy'),
			role,
			...(role === 'boss'
				? {}
				: { walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 } })
		},
		rules,
		7
	);
}

describe('officer and boss tactics (#910)', () => {
	it('is on by default; ?tactics=off turns it off', () => {
		expect(tacticsEnabled('')).toBe(true);
		expect(tacticsEnabled('?tactics=on')).toBe(true);
		expect(tacticsEnabled('?tactics=off')).toBe(false);
		expect(rules.tactics).toBe(TACTICS);
	});

	it('finds a building to play it out on', () => {
		expect(k).toBeGreaterThanOrEqual(0);
		expect(shelterOf(world, inside)).toBe(k);
		expect(shelterOf(world, outside)).toBe(-1);
	});

	describe('the officer’s ambush', () => {
		it('picks a post in cover with sight of the entry door, near but not on it', () => {
			const post = ambushPost(world, door)!;
			expect(post).not.toBeNull();
			const d = Math.hypot(post.x - door.x, post.z - door.z);
			expect(d).toBeGreaterThanOrEqual(TACTICS.ambush.near);
			expect(d).toBeLessThanOrEqual(TACTICS.ambush.far);
			// It sees the door from its eyes.
			expect(
				clearLine(
					world,
					{ x: post.x, y: door.y + TACTICS.ambush.eye, z: post.z },
					{ x: door.x, y: door.y + 1.4, z: door.z }
				)
			).toBe(true);
			// In cover: hard against a building, or by a car or a low wall.
			const wall = world.buildings.some((b) => toRect(b.lot, post) <= TACTICS.ambush.hug);
			const low = world.lows!.rects.some((r) => toRect(r, post) <= TACTICS.ambush.low);
			expect(wall || low).toBe(true);
			// On the street, never inside a lot.
			expect(world.buildings.some((b) => toRect(b.lot, post) === 0)).toBe(false);
		});

		it('takes that post when it saw you go in, and faces the door', () => {
			const { tactic, plan } = sawGoIn('officer');
			expect(tactic.hunch?.building).toBe(k);
			expect(certaintyOf(tactic.hunch)).toBe(1);
			expect(tactic.post).toEqual(ambushPost(world, door));
			expect(plan?.goal).toEqual(tactic.post);
			expect(plan?.face).toEqual(door);
			expect(plan?.mark).toBeNull();
		});

		it('does not lie in wait on a quiet sound from a building', () => {
			const quiet = afoot(inside, { noise: [{ at: inside, reach: 60 }] });
			const heardAlert: Alert = { ...createAlert(), state: 'heard', at: inside };
			const { tactic, plan } = stepTactic(createTactic(), {
				...input('officer', quiet, heardAlert),
				eye: { x: inside.x - 40, y: 10, z: inside.z }
			});
			expect(certaintyOf(tactic.hunch)).toBeLessThan(TACTICS.sure);
			expect(plan).toBeNull();
		});

		it('walks to its post in the city and holds there, watching the door', () => {
			const post = ambushPost(world, door)!;
			let officer = foe('officer', { x: post.x - 120, y: REGULT.stand, z: post.z });
			officer = {
				...officer,
				roam: { ...officer.roam!, tactic: sawGoIn('officer').tactic }
			};
			const start = Math.hypot(officer.position.x - post.x, officer.position.z - post.z);
			const quiet = afoot(inside);
			for (let ms = 0; ms < 30000; ms += STEP_MS)
				officer = stepRoam(officer, rules, quiet, STEP_MS).lead;
			const end = Math.hypot(officer.position.x - post.x, officer.position.z - post.z);
			expect(end).toBeLessThan(Math.min(start, 6));
			expect(officer.roam!.tactic!.post).toEqual(post);
		});

		it('gives the door up once it has waited its fill', () => {
			let { tactic } = sawGoIn('officer');
			for (let ms = 0; ms <= TACTICS.ambush.waitMs; ms += 100)
				tactic = stepTactic(
					tactic,
					input('officer', afoot(inside), createAlert(), { dtMs: 100 })
				).tactic;
			expect(tactic.post).toBeNull();
			expect(tactic.hunch).toBeNull();
		});
	});

	describe('the officer’s callout', () => {
		it('goes out a breath after it spots you, to where it had you', () => {
			let tactic = stepTactic(
				createTactic(),
				input('officer', afoot(outside), spotted(outside, true), { raised: 'spotted' })
			).tactic;
			expect(tactic.calling).toBeNull();
			let calledAt = -1;
			for (let ms = STEP_MS; ms < 3000 && calledAt < 0; ms += STEP_MS) {
				tactic = stepTactic(
					tactic,
					input('officer', afoot(outside), spotted(outside, true))
				).tactic;
				if (tactic.calling) calledAt = ms;
			}
			expect(calledAt).toBeGreaterThanOrEqual(TACTICS.callout.delayMs - STEP_MS);
			expect(calledAt).toBeLessThan(TACTICS.callout.delayMs + 2 * STEP_MS);
			expect(tactic.calling).toEqual(outside);
		});

		it('brings the grunts within range to look, and only those', () => {
			const base = { x: world.xs[4]!, y: REGULT.stand, z: world.zs[4]! };
			const officer = foe('officer', base);
			const calling = { x: base.x + 50, y: 0, z: base.z };
			const caller: Lead = {
				...officer,
				roam: { ...officer.roam!, alert: createAlert(), tactic: { ...createTactic(), calling } }
			};
			const withAlert = (l: Lead): Lead => ({ ...l, roam: { ...l.roam!, alert: createAlert() } });
			const near = withAlert(foe('tactical', { ...base, x: base.x + 300 }));
			const far = withAlert(foe('tactical', { ...base, x: base.x + TACTICS.callout.reach + 200 }));
			const [c, n, f] = command([caller, near, far], world);
			expect(n!.roam!.alert!.state).toBe('heard');
			expect(n!.roam!.alert!.at).toEqual(calling);
			expect(f!.roam!.alert!.state).toBe('unaware');
			expect(c!.roam!.tactic!.calling).toBeNull();
			// Down before the call went out: nobody hears.
			const dead: Lead = { ...caller, health: { ...caller.health, left: 0 } };
			const [, n2] = command([dead, near, far], world);
			expect(n2!.roam!.alert!.state).toBe('unaware');
		});

		it('outranks a sound of the world the grunt was looking into (#1150)', () => {
			const base = { x: world.xs[4]!, y: REGULT.stand, z: world.zs[4]! };
			const officer = foe('officer', base);
			const calling = { x: base.x + 50, y: 0, z: base.z };
			const caller: Lead = {
				...officer,
				roam: { ...officer.roam!, alert: createAlert(), tactic: { ...createTactic(), calling } }
			};
			const grunt = foe('tactical', { ...base, x: base.x + 300 });
			const looking: Lead = {
				...grunt,
				roam: {
					...grunt.roam!,
					alert: { ...createAlert(), state: 'heard', at: base, world: true }
				}
			};
			const [, n] = command([caller, looking], world);
			expect(n!.roam!.alert!.at).toEqual(calling);
			expect(n!.roam!.alert!.world).toBeUndefined();
		});

		it('resets sinceCall only when at least one unspotted grunt hears the callout (#2105)', () => {
			const base = { x: world.xs[4]!, y: REGULT.stand, z: world.zs[4]! };
			const officer = foe('officer', base);
			const calling = { x: base.x + 50, y: 0, z: base.z };
			const caller: Lead = {
				...officer,
				roam: {
					...officer.roam!,
					alert: spotted(calling, true),
					tactic: { ...createTactic(), sinceCall: 7500, calling }
				}
			};
			// Zero tactical grunts (e.g. Wave 3 with Boss only): sinceCall does not drop.
			const boss = {
				...foe('boss', { ...base, x: base.x + 80 }),
				roam: { ...foe('boss', base).roam!, alert: spotted(calling, true) }
			};
			const [cNoGrunts] = command([caller, boss], world);
			expect(cNoGrunts!.roam!.tactic!.calling).toBeNull();
			expect(cNoGrunts!.roam!.tactic!.sinceCall).toBe(7500);

			// All tactical grunts already spotted: sinceCall does not drop.
			const engagedGrunt = {
				...foe('tactical', { ...base, x: base.x + 120 }),
				roam: { ...foe('tactical', base).roam!, alert: spotted(calling, true) }
			};
			const [cEngaged] = command([caller, engagedGrunt], world);
			expect(cEngaged!.roam!.tactic!.calling).toBeNull();
			expect(cEngaged!.roam!.tactic!.sinceCall).toBe(7500);

			// An unspotted grunt in range: alerted, and sinceCall resets to 0.
			const unawareGrunt = {
				...foe('tactical', { ...base, x: base.x + 120 }),
				roam: { ...foe('tactical', base).roam!, alert: createAlert() }
			};
			const [cAlerted, gAlerted] = command([caller, unawareGrunt], world);
			expect(gAlerted!.roam!.alert!.state).toBe('heard');
			expect(cAlerted!.roam!.tactic!.sinceCall).toBe(0);
		});
	});

	describe('the boss', () => {
		it('brings the building down only when it is sure you are inside', () => {
			// It saw you go in.
			const saw = sawGoIn('boss');
			expect(saw.plan?.mark).toEqual({ kind: 'building', building: k });
			// A loud signal from inside, recently: sure enough.
			const eye = { x: inside.x - 40, y: 10, z: inside.z };
			const heardAlert: Alert = { ...createAlert(), state: 'heard', at: inside };
			const loud = stepTactic(createTactic(), {
				...input('boss', afoot(inside, { noise: [{ at: inside, reach: 700 }] }), heardAlert),
				eye
			});
			expect(certaintyOf(loud.tactic.hunch)).toBeGreaterThanOrEqual(TACTICS.sure);
			expect(loud.plan?.mark).toEqual({ kind: 'building', building: k });
			// A quiet one: it merely suspects. No.
			const quiet = stepTactic(createTactic(), {
				...input('boss', afoot(inside, { noise: [{ at: inside, reach: 60 }] }), heardAlert),
				eye
			});
			expect(certaintyOf(quiet.tactic.hunch)).toBeLessThan(TACTICS.sure);
			expect(quiet.plan?.mark?.kind).not.toBe('building');
			// Sure, but long ago: the hunch has faded under the threshold.
			let faded = saw.tactic;
			for (let ms = 0; ms < TACTICS.seenMs + TACTICS.holdMs * (1 - TACTICS.sure) + 1000; ms += 500)
				faded = stepTactic(
					faded,
					input('boss', afoot(inside), createAlert(), { dtMs: 500 })
				).tactic;
			expect(certaintyOf(faded.hunch)).toBeLessThan(TACTICS.sure);
			// It has you in the open: no siege.
			const open = stepTactic(saw.tactic, input('boss', afoot(outside), spotted(outside, true)));
			expect(open.plan).toBeNull();
		});

		it('never sets out to bring a depot down (#1955): it is a bunker', () => {
			const bunkered = {
				...world,
				buildings: world.buildings.map((b, i) => (i === k ? { ...b, bunker: true as const } : b))
			};
			const at = (role: Role, q: Quarry, a: Alert | undefined) => ({
				...input(role, q, a),
				world: bunkered
			});
			const seen = stepTactic(createTactic(), at('boss', afoot(outside), spotted(outside, true)));
			const went = stepTactic(seen.tactic, at('boss', afoot(inside), spotted(outside, false)));
			// It is sure you are in there, and still never makes the building its mark.
			expect(certaintyOf(went.tactic.hunch)).toBeGreaterThanOrEqual(TACTICS.sure);
			expect(went.plan?.mark?.kind).not.toBe('building');
		});

		it('reads every depot in the city as a bunker, and nothing else (#1955)', () => {
			const city = withDepots(layout);
			const ids = depotsOf(city).map((d) => d.building);
			const w = roamWorld(city, cityWorld(city));
			expect(ids.length).toBeGreaterThan(0);
			w.buildings.forEach((b, i) => expect(!!b.bunker).toBe(ids.includes(i)));
		});

		it('pours its guns and cannon into that building, and they land on it', () => {
			// On the street before its -x wall, up the street from it.
			const street = world.xs.reduce((a, x) =>
				Math.abs(x - lot.x0) < Math.abs(a - lot.x0) ? x : a
			);
			let boss = foe('boss', { x: street, y: 60, z: midZ - 150 }, { x: 0, y: 0, z: 1 });
			boss = { ...boss, roam: { ...boss.roam!, tactic: sawGoIn('boss').tactic } };
			let onIt = 0;
			let cannon = 0;
			for (let ms = 0; ms < 20000; ms += STEP_MS) {
				const out = stepRoam(boss, rules, afoot(inside), STEP_MS);
				boss = out.lead;
				for (const s of out.shots) {
					if (toRect(lot, s.to) < 1.5) onIt++;
					if (s.kind === 'cannon') cannon++;
				}
			}
			expect(onIt).toBeGreaterThan(40);
			expect(cannon).toBeGreaterThan(6);
		});

		it('smashes the cars where it thinks you are only while it cannot see you', () => {
			const cars = world.cars!;
			const c = cars.findIndex((p) => p.y < 1 && Math.abs(p.x - world.xs[4]!) < 400);
			const car = cars[c]!;
			const spot = { x: car.x + 3, y: 0, z: car.z };
			const lost: Alert = { ...spotted(spot, false), state: 'heard' };
			const blind = stepTactic(createTactic(), input('boss', afoot(spot), lost));
			expect(blind.plan?.mark?.kind).toBe('car');
			const seeing = stepTactic(createTactic(), input('boss', afoot(spot), spotted(spot, true)));
			expect(seeing.plan).toBeNull();
			// Nothing to go on: no cars smashed.
			expect(stepTactic(createTactic(), input('boss', afoot(spot), createAlert())).plan).toBeNull();
		});

		it('wrecks them: a burst and a cannon pair on each car, then the next', () => {
			const cars = world.cars!;
			const c = cars.findIndex(
				(p) => p.y < 1 && cars.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 25).length >= 2
			);
			const car = cars[c]!;
			const spot = { x: car.x, y: 0, z: car.z };
			const node = nearestNode(world, car);
			let boss = foe('boss', { x: world.xs[node.i]!, y: 50, z: world.zs[node.j]! });
			boss = {
				...boss,
				roam: { ...boss.roam!, alert: { ...spotted(spot, false), state: 'heard', ms: 0 } }
			};
			const hits: number[] = [];
			for (let ms = 0; ms < 8000; ms += STEP_MS) {
				const out = stepRoam(boss, rules, afoot({ x: car.x + 2000, y: 0, z: car.z }), STEP_MS);
				boss = out.lead;
				for (const s of out.shots)
					cars.forEach((p, i) => {
						if (Math.hypot(p.x - s.to.x, p.z - s.to.z) < 3) hits.push(i);
					});
			}
			expect(boss.roam!.tactic!.smashed.length).toBeGreaterThanOrEqual(2);
			for (const i of boss.roam!.tactic!.smashed)
				expect(hits.filter((h) => h === i).length).toBeGreaterThanOrEqual(10);
		});

		it('leads the sweep: down one street, its escorts on the parallel streets', () => {
			const P = { x: world.xs[6]! + 30, y: 0, z: world.zs[5]! + 4 };
			const bossAt = { x: world.xs[1]!, y: 50, z: world.zs[5]! };
			const lanes = sweepLanes(world, bossAt, P, 3);
			// Along x (it is further off in x): the streets along x, one per lane, each next to the boss's.
			expect(lanes[0]!.z).toBe(world.zs[5]);
			expect(lanes.map((l) => l.z).sort((a, b) => a - b)).toEqual([
				world.zs[4],
				world.zs[5],
				world.zs[6]
			]);
			for (const l of lanes) expect(l.x).toBeGreaterThan(P.x);

			const boss0 = foe('boss', bossAt);
			const boss: Lead = {
				...boss0,
				roam: {
					...boss0.roam!,
					alert: { ...createAlert(), state: 'heard', at: P },
					tactic: createTactic()
				}
			};
			const e1 = foe('officer', { x: world.xs[1]!, y: REGULT.stand, z: world.zs[4]! });
			const e2 = foe('officer', { x: world.xs[1]!, y: REGULT.stand, z: world.zs[6]! });
			const [b, o1, o2] = command([boss, e1, e2], world);
			expect(b!.roam!.tactic!.order).toEqual(lanes[0]);
			const orders = [o1!.roam!.tactic!.order!, o2!.roam!.tactic!.order!];
			expect(orders.map((o) => o.z).sort((a, b) => a - b)).toEqual([world.zs[4], world.zs[6]]);
			// Each escort goes down its street.
			let walker = o1!;
			const goal = orders[0]!;
			const start = Math.hypot(walker.position.x - goal.x, walker.position.z - goal.z);
			for (let ms = 0; ms < 5000; ms += STEP_MS)
				walker = stepRoam(walker, rules, afoot({ x: 0, y: 0, z: -5000 }), STEP_MS).lead;
			expect(Math.hypot(walker.position.x - goal.x, walker.position.z - goal.z)).toBeLessThan(
				start - 60
			);
			// Not searching (it has you, or nothing at all): no sweep.
			const calm: Lead = { ...boss, roam: { ...boss.roam!, alert: createAlert() } };
			const [, q1] = command([calm, e1, e2], world);
			expect(q1!.roam!.tactic?.order ?? null).toBeNull();
		});
	});

	it('leaves the grunt and a foe with no plan exactly as before', () => {
		const at = { x: world.xs[3]!, y: REGULT.stand, z: world.zs[3]! };
		const quarry = afoot({ x: at.x, y: 0, z: at.z + 60 });
		for (const role of ['tactical', 'officer'] as const) {
			let a = foe(role, at);
			let b = foe(role, at);
			for (let ms = 0; ms < 6000; ms += STEP_MS) {
				const sa = stepRoam(a, rules, quarry, STEP_MS);
				const sb = stepRoam(b, { ...rules, tactics: null }, quarry, STEP_MS);
				expect(sa.shots).toEqual(sb.shots);
				expect(sa.lead.position).toEqual(sb.lead.position);
				a = sa.lead;
				b = sb.lead;
			}
		}
	});
});

describe('where your own fire lands is not where you are (#2069)', () => {
	/** A podium building: its base fills the lot, its tower stands back from the -x edge. */
	const p = world.buildings.findIndex((b) => {
		const [base, tower] = b.boxes;
		if (!base || !tower) return false;
		const roof = base.center.y + base.half.y;
		const back = tower.center.x - tower.half.x - b.lot.x0;
		return roof < b.top - 2 && back >= 2;
	});
	const podium = world.buildings[p]!;
	const base = podium.boxes[0]!;
	const tower = podium.boxes[1]!;
	const pz = (podium.lot.z0 + podium.lot.z1) / 2;
	/** A missile bursting against the podium base just inside its wall, between the lot edge and the tower. */
	const burst = {
		x: (podium.lot.x0 + tower.center.x - tower.half.x) / 2,
		y: base.center.y + base.half.y - 0.5,
		z: pz
	};
	/** The Veritech, firing from 420 m off. */
	const veritech = { x: podium.lot.x0 - 420, y: 40, z: pz };

	it('the boss does not siege an empty building a missile burst on', () => {
		expect(p).toBeGreaterThanOrEqual(0);
		expect(shelterOf(world, burst)).toBe(p);
		const noise = noises({
			position: veritech,
			afoot: false,
			legs: false,
			boost: false,
			stride: false,
			landed: null,
			footLanded: null,
			rounds: [],
			launched: 0,
			bursts: [burst]
		});
		const quarry: Quarry = { position: veritech, afoot: false, forward: null, noise };
		const eye = { x: podium.lot.x1 + 60, y: 10, z: pz };
		for (const role of ['boss', 'officer'] as const) {
			const out = stepTactic(createTactic(), { ...input(role, quarry, createAlert()), eye });
			expect(out.tactic.hunch).toBeNull();
			expect(out.plan?.mark?.kind).not.toBe('building');
		}
	});
});
