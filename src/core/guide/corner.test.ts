import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { GLAUG_BOOSTERS } from '../mind/boosters';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import {
	CORNERS,
	CORNER_LOOK_MS,
	CORNER_STUCK_MS,
	cornerOf,
	cornersEnabled,
	createPeek,
	peeking,
	stepPeek,
	type Peek,
	type PeekInput
} from './corner';
import { FOOTWORK, freeHalf } from './footwork';
import type { Lead } from './lead';
import {
	ROAM,
	inLine,
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from './roam';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
/** #411's rules: it always knows where you are, so a Veritech is charged at once. */
const standard: RoamRules = { ...roamRules(world), learned: null };
const off: RoamRules = { ...standard, corners: null };

/** An intersection: the street along z at `xs[I]`, the cross street along x at `zs[J]`. */
const I = 3;
const J = 3;
const at = { x: world.xs[I]!, y: REGULT.stand, z: world.zs[J]! };
const half = world.xw[I]! / 2;
const crossHalf = world.zw[J]! / 2;

function foe(role: Role, rules: RoamRules, seed = 0, start = at): Lead {
	const walks = role !== 'boss';
	const position = walks ? start : { ...start, y: ROAM.height.hunt };
	return startRoam(
		{
			travelled: 0,
			position,
			before: position,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: true,
			health: createHealth(role === 'tactical' ? 'grunt' : 'heavy'),
			role,
			...(walks
				? {
						walker: {
							stand: REGULT.stand,
							grounded: true,
							stride: 0,
							hopMs: 0,
							...(role === 'officer' ? { boosters: GLAUG_BOOSTERS, hover: 1 } : {})
						}
					}
				: {})
		},
		rules,
		seed
	);
}

/** A Veritech on its legs `d` m up the foe's street from the intersection, its nose on it. */
const machine = (d: number): Quarry => ({
	position: { x: at.x, y: 8, z: at.z + d },
	afoot: false,
	forward: { x: 0, y: 0, z: -1 }
});
const pilot = (d: number): Quarry => ({
	position: { x: at.x, y: 0, z: at.z + d },
	afoot: true,
	forward: null
});

/** `seconds` of steps: the foe after, and what it did on the way. */
function run(lead: Lead, rules: RoamRules, quarry: Quarry, seconds: number) {
	let l = lead;
	let widest = 0;
	let shots = 0;
	let hops = 0;
	let throughWall = 0;
	let facing = 1;
	let hid = 0;
	let steps = 0;
	let outs = 0;
	for (let k = 0; k < Math.round((seconds * 1000) / STEP_MS); k++) {
		const was = l;
		const out = stepRoam(l, rules, quarry, STEP_MS);
		l = out.lead;
		const wide = Math.abs(l.position.x - at.x);
		widest = Math.max(widest, wide);
		shots += out.shots.length;
		if (out.jumped && !l.walker?.hovering && peeking(was.roam!.peek)) hops++;
		// Past its street's building line anywhere but in the cross street: through a wall.
		if (wide > half && Math.abs(l.position.z - at.z) > crossHalf) throughWall++;
		if (was.roam!.peek?.phase === 'in' && l.roam!.peek?.phase === 'out') outs++;
		if (k * STEP_MS > 1500) {
			steps++;
			const f = rotateVector(l.orientation, { x: 0, y: 0, z: 1 });
			const to = { x: quarry.position.x - l.position.x, z: quarry.position.z - l.position.z };
			facing = Math.min(
				facing,
				(f.x * to.x + f.z * to.z) / (Math.hypot(to.x, to.z) * Math.hypot(f.x, f.z))
			);
			if (!inLine(world, l.position, quarry)) hid++;
		}
	}
	return { lead: l, widest, shots, hops, throughWall, facing, hid: hid / steps, outs };
}

describe('the corner (#1150): a foe fires from a street corner and steps behind it', () => {
	it('is standard, and `?corners=off` is its kill switch', () => {
		expect(cornersEnabled('')).toBe(true);
		expect(cornersEnabled('?corners=off')).toBe(false);
		expect(roamRules(world).corners).toBe(CORNERS);
	});

	it('gives each unit type its own: only the officer takes a corner', () => {
		expect(CORNERS.tactical).toBeNull();
		expect(CORNERS.boss).toBeNull();
		expect(cornerOf(CORNERS, 'officer')).toBe(CORNERS.officer);
		// No role (a run without waves): the power armour never hides.
		expect(cornerOf(CORNERS, undefined)).toBeNull();
		// It gives a corner up before the machine is near enough to back away from (guide/footwork).
		expect(CORNERS.officer.near).toBeGreaterThan(FOOTWORK.officer.back);
	});

	describe('stepPeek', () => {
		const c = CORNERS.officer;
		const found = { i: 3, j: 3, side: 1, depth: 10 };
		const never = (): never => {
			throw new Error('asked');
		};
		const base: PeekInput = {
			corner: c,
			engaged: true,
			held: true,
			there: true,
			inStreet: true,
			bursts: 0,
			left: 0,
			find: () => found,
			hidden: () => true,
			dtMs: STEP_MS,
			r: () => 0.5
		};
		const out: Peek = { ...createPeek(), phase: 'out', at: found, bursts: 2 };

		it('takes a corner at hand only while it holds; with none, it looks again later', () => {
			const idle = createPeek();
			expect(stepPeek(idle, { ...base, engaged: false, find: never, r: never })).toBe(idle);
			const taken = stepPeek(idle, { ...base, bursts: 2, r: never });
			expect(taken.phase).toBe('out');
			expect(taken.at).toEqual(found);
			const none = stepPeek(idle, { ...base, find: () => null, r: never });
			expect(none.phase).toBe('none');
			expect(none.waitMs).toBe(CORNER_LOOK_MS);
			// Till then it does not ask.
			expect(stepPeek(none, { ...base, find: never }).phase).toBe('none');
		});

		it('steps behind the corner once a burst has finished, or after too long in the open', () => {
			// Mid-burst, or none since it stepped out: it stays out.
			expect(stepPeek(out, { ...base, bursts: 3, left: 4 }).phase).toBe('out');
			expect(stepPeek(out, { ...base, bursts: 2 }).phase).toBe('out');
			const back = stepPeek(out, { ...base, bursts: 3, left: 0 });
			expect(back.phase).toBe('in');
			expect(back.hideMs).toBe((c.hideMs[0] + c.hideMs[1]) / 2);
			// Its time in the open counts only at its place.
			let p = out;
			for (let ms = 0; ms < c.outMs + 100; ms += STEP_MS)
				p = stepPeek(p, { ...base, bursts: 2, there: false });
			expect(p.phase).toBe('out');
			for (let ms = 0; ms < c.outMs + 100 && p.phase === 'out'; ms += STEP_MS)
				p = stepPeek(p, { ...base, bursts: 2 });
			expect(p.phase).toBe('in');
		});

		it('waits behind it, then steps out again; seen there, it gives the corner up', () => {
			const hiding: Peek = { ...out, phase: 'in', hideMs: 1500 };
			let p = hiding;
			let steps = 0;
			for (; p.phase === 'in' && steps < 500; steps++) p = stepPeek(p, { ...base, bursts: 3 });
			expect(p.phase).toBe('out');
			expect(p.bursts).toBe(3);
			expect(steps * STEP_MS).toBeGreaterThanOrEqual(1500);
			expect(steps * STEP_MS).toBeLessThan(1600);
			const seen = stepPeek({ ...hiding, ms: 1500 }, { ...base, hidden: () => false });
			expect(seen.phase).toBe('leave');
		});

		it('gives it up when the fight moves on, back into its street first, and rests', () => {
			for (const over of [{ engaged: false }, { held: false }]) {
				const leaving = stepPeek(out, { ...base, ...over });
				expect(leaving.phase).toBe('leave');
				// Still out in the cross street: it is not done yet.
				const still = stepPeek(leaving, { ...base, ...over, inStreet: false });
				expect(peeking(still)).toBe(true);
				const done = stepPeek(still, { ...base, ...over });
				expect(done.phase).toBe('none');
				expect(done.at).toBeNull();
				expect(done.waitMs).toBe(c.againMs);
			}
			// Something in its way for too long: it gives up there too.
			let p: Peek = { ...out, phase: 'in', hideMs: 1500 };
			for (let ms = 0; ms <= CORNER_STUCK_MS && p.phase === 'in'; ms += STEP_MS)
				p = stepPeek(p, { ...base, there: false });
			expect(p.phase).toBe('leave');
		});
	});

	describe('in the city', () => {
		it('the officer fires from the corner, hides behind it between bursts, and comes out again', () => {
			const out = run(foe('officer', standard), standard, machine(150), 16);
			// Into the cross street, past the corner building's line, and only there.
			expect(out.widest).toBeGreaterThan(half + CORNERS.officer.depth - 3);
			expect(out.throughWall).toBe(0);
			// Out of the machine's line a good share of the fight, and back out more than once.
			expect(out.hid).toBeGreaterThan(0.25);
			expect(out.outs).toBeGreaterThanOrEqual(2);
			// It fires as it comes round the corner, its nose on the machine throughout,
			// and its feet on the street: a hop would show it over the roofs.
			expect(out.shots).toBeGreaterThanOrEqual(3 * ROAM.burstRounds);
			expect(out.facing).toBeGreaterThan(0.7);
			expect(out.hops).toBe(0);
			// Cover costs it fire: fewer rounds than standing in the street.
			const stood = run(foe('officer', off), off, machine(150), 16);
			expect(stood.widest).toBeLessThan(half);
			expect(stood.hid).toBe(0);
			expect(out.shots).toBeLessThan(stood.shots);
		});

		it('the grunt and the boss never leave their street', () => {
			for (const role of ['tactical', 'boss'] as const) {
				const out = run(foe(role, standard), standard, machine(150), 12);
				expect(out.widest).toBeLessThanOrEqual(freeHalf(world.xw[I]!) + 1);
				expect(out.lead.roam!.peek).toBeUndefined();
				const same = run(foe(role, off), off, machine(150), 12);
				expect(out.lead.position).toEqual(same.lead.position);
			}
		});

		it('with the machine close it backs away as before; a pilot on foot it does not hide from', () => {
			for (const quarry of [machine(90), pilot(80)]) {
				const a = run(foe('officer', standard), standard, quarry, 8);
				const b = run(foe('officer', off), off, quarry, 8);
				expect(a.lead.position).toEqual(b.lead.position);
				expect(a.lead.roam!.seed).toBe(b.lead.roam!.seed);
				expect(a.shots).toBe(b.shots);
			}
		});

		it('with no cross street at hand it stands in its street, exactly as before', () => {
			// Mid-block on the long run of the cross street, the machine on up it.
			const mid = { ...at, x: (world.xs[I]! + world.xs[I + 1]!) / 2 };
			expect(world.xs[I + 1]! - mid.x).toBeGreaterThan(CORNERS.officer.reach);
			const quarry: Quarry = {
				position: { x: mid.x + 150, y: 8, z: at.z },
				afoot: false,
				forward: { x: -1, y: 0, z: 0 }
			};
			const place = (rules: RoamRules): Lead => {
				const made = foe('officer', rules, 0, mid);
				return {
					...made,
					roam: { ...made.roam!, node: { i: I + 1, j: J }, from: { i: I, j: J }, joined: true }
				};
			};
			let a = place(standard);
			let b = place(off);
			for (let ms = 0; ms < 8000; ms += STEP_MS) {
				a = stepRoam(a, standard, quarry, STEP_MS).lead;
				b = stepRoam(b, off, quarry, STEP_MS).lead;
			}
			expect(a.position).toEqual(b.position);
			expect(a.roam!.seed).toBe(b.roam!.seed);
			expect(peeking(a.roam!.peek)).toBe(false);
		});

		it('the machine coming on, it gives the corner up from inside its street and backs away', () => {
			const held = run(foe('officer', standard), standard, machine(150), 7);
			expect(peeking(held.lead.roam!.peek)).toBe(true);
			const pressed = run(held.lead, standard, machine(95), 6);
			expect(peeking(pressed.lead.roam!.peek)).toBe(false);
			expect(pressed.throughWall).toBe(0);
			// Back down its street, away from the machine.
			expect(pressed.lead.position.z).toBeLessThan(at.z - 5);
			expect(Math.abs(pressed.lead.position.x - at.x)).toBeLessThan(half);
		});

		it('is the same every time: its rolls are its own seeded generator’s', () => {
			const a = run(foe('officer', standard, 3), standard, machine(150), 12);
			const b = run(foe('officer', standard, 3), standard, machine(150), 12);
			expect(a.lead.position).toEqual(b.lead.position);
			expect(a.lead.roam!.peek).toEqual(b.lead.roam!.peek);
		});
	});
});
