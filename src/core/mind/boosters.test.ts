import { describe, expect, it } from 'vitest';
import { strideFall } from '../body/gait';
import { cityWorld } from '../world/city';
import { cityLayout } from '../city/layout';
import { createHealth } from '../combat/damage';
import type { Box } from '../collision/proxy';
import { createShield } from '../collision/shield';
import { asWalker, pickPods, PODS, type PodTuning } from '../foes/pods';
import { ALERT, createAlert } from '../guide/alert';
import policy from '../guide/regultPolicy.json';
import type { Lead } from '../guide/lead';
import {
	lowsOf,
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from '../guide/roam';
import { STEP_MS } from '../loop';
import type { Role } from '../waves/waves';
import { airStep, GLAUG_BOOSTERS, lowAhead, REGULT_BOOSTERS } from './boosters';
import { createBody, GLAUG, move, REGULT, type PodBody, type RegultBody } from './regult';
import type { MindWorld, Thing } from './world';

const layout = cityLayout(7);
const world = roamWorld(layout, cityWorld(layout));
/** A pilot far off and indoors: nothing to hunt, so it wanders. */
const far: Quarry = { position: { x: 5000, y: 4, z: 5000 }, afoot: true, forward: null };

/** A car's collision box: 4.6 m long, 1.9 m wide, `top` m tall, standing on the street at (x, z). */
const car = (x: number, z: number, top = 1.8): Box => ({
	center: { x, y: top / 2, z },
	half: { x: 2.3, y: top / 2, z: 0.95 },
	orientation: { x: 0, y: 0, z: 0, w: 1 }
});

function pod(role: Role, pods: PodTuning | null, rules: RoamRules): Lead {
	const at = { x: world.xs[3]!, y: 12, z: world.zs[3]! };
	return asWalker(
		startRoam(
			{
				travelled: 0,
				position: at,
				before: at,
				orientation: { x: 0, y: 0, z: 0, w: 1 },
				moving: true,
				health: createHealth('leader'),
				role
			},
			rules
		),
		pods
	);
}

/** Walks it till it is on its feet and on its way down a street: where it is, and its heading. */
function underway(l: Lead, rules: RoamRules): Lead {
	for (let k = 0; k < 6000; k++) {
		l = stepRoam(l, rules, far, STEP_MS).lead;
		const v = l.roam!.velocity;
		if (k > 120 && l.walker!.grounded && Math.hypot(v.x, v.z) > 20) return l;
	}
	throw new Error('it never got going');
}

/** A world with nothing low on its streets: only the hops it takes on its own. */
const bare: RoamRules = roamRules({ ...world, lows: lowsOf([]) });

/** Its next hop from a walk: metres it covers over the ground from push-off to landing. */
function hopRange(role: Role, pods: PodTuning | null): number {
	let l = underway(pod(role, pods, bare), bare);
	// Due to jump now.
	l = { ...l, walker: { ...l.walker!, hopMs: 0 } };
	let flying = false;
	let covered = 0;
	for (let k = 0; k < 1200; k++) {
		const out = stepRoam(l, bare, far, STEP_MS);
		if (out.jumped) flying = true;
		if (flying)
			covered += Math.hypot(out.lead.position.x - l.position.x, out.lead.position.z - l.position.z);
		const fell = strideFall(l.walker, out.lead.walker);
		l = out.lead;
		if (flying && fell === 'land') return covered;
	}
	throw new Error('it never landed');
}

/**
 * Walks it at a car parked square on its way, 80 m ahead: the lowest its
 * soles came over the car's top while over it (Infinity if never over it),
 * and whether it hovered.
 */
function pastACar(role: Role, pods: PodTuning | null) {
	const start = underway(pod(role, pods, bare), bare);
	const v = start.roam!.velocity;
	const s = Math.hypot(v.x, v.z);
	const at = { x: start.position.x + (v.x / s) * 80, z: start.position.z + (v.z / s) * 80 };
	const top = 1.8;
	const rules = roamRules({ ...world, lows: lowsOf([car(at.x, at.z, top)]) });
	// No hop of its own on the way: only the car lifts it.
	let l: Lead = { ...start, walker: { ...start.walker!, hopMs: 1e9 } };
	let lowest = Infinity;
	let hovered = false;
	for (let k = 0; k < 360; k++) {
		l = stepRoam(l, rules, far, STEP_MS).lead;
		l = { ...l, walker: { ...l.walker!, hopMs: Math.max(l.walker!.hopMs, 1e6) } };
		if (l.walker!.hovering) hovered = true;
		const p = l.position;
		if (Math.abs(p.x - at.x) < 2.3 && Math.abs(p.z - at.z) < 2.3)
			lowest = Math.min(lowest, p.y - l.walker!.stand - top);
	}
	return { lowest, hovered };
}

describe("the Glaug's boosters (#770)", () => {
	it('are the officer pod’s alone, and `?glaughop=off` takes them away', () => {
		const at = { x: 0, y: 12, z: 0 };
		const lead = (role: Role): Lead => ({
			travelled: 0,
			position: at,
			before: at,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: true,
			health: createHealth('leader'),
			role,
			roam: startRoam(
				{
					travelled: 0,
					position: at,
					before: at,
					orientation: { x: 0, y: 0, z: 0, w: 1 },
					moving: true,
					health: createHealth('leader')
				},
				bare
			).roam!
		});
		expect(pickPods('')?.boosters).toBe(true);
		expect(asWalker(lead('officer'), PODS).walker?.boosters).toBe(GLAUG_BOOSTERS);
		expect(asWalker(lead('tactical'), PODS).walker?.boosters).toBeUndefined();
		const off = pickPods('?glaughop=off');
		expect(off?.boosters).toBe(false);
		expect(off?.models).toEqual(PODS.models);
		expect(asWalker(lead('officer'), off).walker?.boosters).toBeUndefined();
		// The pods themselves stay on.
		expect(asWalker(lead('officer'), off).walker?.stand).toBe(10.5);
	});

	it('hop the Glaug further than a Regult; with the kill switch, as far', () => {
		const regult = hopRange('tactical', PODS);
		const glaug = hopRange('officer', PODS);
		expect(glaug).toBeGreaterThan(regult * 1.4);
		expect(hopRange('officer', pickPods('?glaughop=off'))).toBeCloseTo(regult, 0);
	});

	it('boost-hover the Glaug over a parked car, legs tucked, soles clear of its roof', () => {
		const { lowest, hovered } = pastACar('officer', PODS);
		expect(hovered).toBe(true);
		expect(lowest).toBeGreaterThan(GLAUG_BOOSTERS.hover!.clear * 0.6);
		expect(lowest).toBeLessThan(Infinity);
	});

	it('walk a Regult through it, and the Glaug with the kill switch', () => {
		for (const [role, pods] of [
			['tactical', PODS],
			['officer', pickPods('?glaughop=off')]
		] as const) {
			const { lowest, hovered } = pastACar(role, pods);
			expect(hovered).toBe(false);
			expect(lowest).toBeLessThan(0);
		}
	});

	it('hover only while there is hover time, and settle when there is nothing under', () => {
		const h = GLAUG_BOOSTERS.hover!;
		let lift = { feet: 0, vy: 0, hover: 1 };
		for (let k = 0; k < 120; k++) lift = airStep(lift, 2, GLAUG_BOOSTERS, STEP_MS / 1000);
		expect(lift.feet).toBeCloseTo(2 + h.clear, 1);
		expect(lift.hover).toBeCloseTo(1 - 2000 / h.ms, 2);
		// Out of hover time: it falls.
		const empty = airStep({ ...lift, hover: 0 }, 2, GLAUG_BOOSTERS, 0.1);
		expect(empty.vy).toBeLessThan(0);
		// A Regult's boosters never hover.
		expect(airStep({ feet: 5, vy: 0, hover: 1 }, 2, REGULT_BOOSTERS, 0.1).vy).toBeLessThan(0);
		// Its line: what is low on it, out to the look.
		const at = (x: number, z: number) => (Math.abs(x - 15) < 2 && Math.abs(z) < 2 ? 1.8 : 0);
		expect(lowAhead(at, 0, 0, 1, 0, 20, 2)).toBe(1.8);
		expect(lowAhead(at, 0, 0, 0, 1, 20, 2)).toBe(0);
	});
});

/** An empty city for a body: open floor everywhere, and `things` on it. */
function open(things: Thing[]): MindWorld {
	const cells = new Map<number, number[]>();
	const key = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048);
	things.forEach((t, k) => {
		for (let cx = Math.floor((t.x - t.radius) / 32); cx <= Math.floor((t.x + t.radius) / 32); cx++)
			for (
				let cz = Math.floor((t.z - t.radius) / 32);
				cz <= Math.floor((t.z + t.radius) / 32);
				cz++
			) {
				const l = cells.get(key(cx, cz));
				if (l) l.push(k);
				else cells.set(key(cx, cz), [k]);
			}
	});
	return {
		solids: [],
		things,
		bounds: { x0: -5000, x1: 5000, z0: -5000, z1: 5000 },
		solidCells: new Map(),
		thingCells: cells,
		xs: [],
		zs: [],
		closed: new Set(),
		stamp: new Uint32Array(1),
		stampNow: 0
	};
}

/** A body walking up +z at full pace on the street. */
function walking(spec: PodBody): RegultBody {
	return { ...createBody(0, spec.stand, 0, 0), grounded: true, speed: spec.top };
}

describe('the Glaug as a body a mind can drive (#770)', () => {
	/** It holds its jump motor `holdS` seconds, then lets go: metres from push-off to landing. */
	function jump(spec: PodBody, w: MindWorld, holdS: number) {
		let b = walking(spec);
		let k = 0;
		let left = -1;
		let peak = 0;
		for (; k < 2000; k++) {
			const jumpCmd = k * STEP_MS < holdS * 1000 ? 1 : -1;
			b = { ...b, motor: [0, 0, 1, jumpCmd, -1], decideMs: 1e9 };
			b = move(b, w, STEP_MS, spec).body;
			if (!b.grounded && left < 0) left = b.z;
			peak = Math.max(peak, b.y - spec.stand);
			if (left >= 0 && b.grounded) break;
		}
		return { range: b.z - left, peak, body: b };
	}

	it('jumps further than a Regult on the same motor', () => {
		const w = open([]);
		const regult = jump(REGULT, w, 0.6);
		const glaug = jump(GLAUG, w, 0.6);
		expect(glaug.range).toBeGreaterThan(regult.range * 1.2);
		expect(glaug.peak).toBeGreaterThan(regult.peak);
	});

	it('holds its jump over a car at its hover clearance, where a Regult climbs on', () => {
		const top = 1.6;
		const w = open([{ x: 0, y: 0, z: 40, height: top, radius: 2.5, category: 'car', id: 0 }]);
		const h = GLAUG.hover!;
		// It holds the jump motor all the way past the car.
		let b = walking(GLAUG);
		let over = Infinity;
		for (let k = 0; k < 150; k++) {
			b = { ...b, motor: [0, 0, 1, 1, -1], decideMs: 1e9 };
			b = move(b, w, STEP_MS, GLAUG).body;
			if (Math.abs(b.z - 40) < 2.5) over = Math.min(over, b.y - GLAUG.stand - top);
		}
		expect(over).toBeGreaterThan(h.clear * 0.6);
		expect(over).toBeLessThan(h.clear + 1.5);
		// A Regult on the same motor just climbs.
		let r = walking(REGULT);
		let rOver = Infinity;
		for (let k = 0; k < 150; k++) {
			r = { ...r, motor: [0, 0, 1, 1, -1], decideMs: 1e9 };
			r = move(r, w, STEP_MS).body;
			if (Math.abs(r.z - 40) < 2.5) rOver = Math.min(rOver, r.y - REGULT.stand - top);
		}
		expect(rOver).toBeGreaterThan(h.clear + 1.5);
	});
});

describe('Regult street traversal (#2112)', () => {
	const start = underway(pod('tactical', PODS, bare), bare);
	const v = start.roam!.velocity;
	const s = Math.hypot(v.x, v.z);
	const along = (d: number) => ({
		x: start.position.x + (d * v.x) / s,
		z: start.position.z + (d * v.z) / s
	});
	const obstacle = (d: number, h = 1.8) => car(along(d).x, along(d).z, h);
	const machine: Quarry = { position: { ...along(230), y: 13 }, afoot: false, forward: null };
	function drive(boxes: Box[], prey: Quarry, learned: boolean, weak = false) {
		const rules = {
			...roamRules({ ...world, lows: lowsOf(boxes) }, undefined, null, ALERT),
			reasonedHops: true,
			lab: learned ? { policy, alarms: () => [] } : null
		};
		let lead: Lead = {
			...start,
			roam: {
				...start.roam!,
				alert: prey.afoot
					? createAlert()
					: {
							...createAlert(),
							at: prey.position,
							state: 'spotted',
							sees: true,
							lookMs: 300,
							seeMs: 500
						}
			},
			health: weak ? { ...start.health, left: 1 } : start.health,
			...(weak
				? { shield: { ...createShield(), capacity: 2, spent: 2, down: true, hitAt: 1000 } }
				: {}),
			walker: { ...start.walker!, hopMs: 0 }
		};
		let jumps = 0;
		const actions = new Set<string>();
		let lowest = Infinity;
		for (let i = 0; i < 180; i++) {
			const out = stepRoam(lead, rules, prey, STEP_MS);
			if (out.jumped) jumps++;
			lead = out.lead;
			if (lead.roam!.acted) actions.add(lead.roam!.acted);
			const p = lead.position;
			if (Math.hypot(p.x - along(14).x, p.z - along(14).z) < 1)
				lowest = Math.min(lowest, p.y - lead.walker!.stand);
		}

		return { actions, jumps, lowest, grounded: lead.walker!.grounded };
	}
	it.each([false, true])(
		'keeps its feet during a charge or retreat on an open street (lab %s)',
		(learned) => {
			const charge = drive([], machine, learned);
			const retreat = drive([], machine, learned, true);
			expect(charge.actions.has('hunt')).toBe(true);
			expect(retreat.actions.has('wary')).toBe(true);
			expect(charge.jumps + retreat.jumps).toBe(0);
		}
	);
	it.each([false, true])('only jumps over a low obstacle with room to land (lab %s)', (learned) => {
		expect(drive([], far, learned).jumps).toBe(0);
		const over = drive([obstacle(14)], far, learned);
		expect(over.jumps).toBe(1);
		expect(over.lowest).toBeGreaterThan(1.8);
		expect(over.lowest).toBeLessThan(Infinity);
		expect(over.grounded).toBe(true);
		expect(drive([obstacle(14, 25)], machine, learned).jumps).toBe(0);
		expect(drive([obstacle(0)], far, learned).jumps).toBe(0);
		// A continuous barrier longer than the whole hop leaves no landing.
		const wall = { ...obstacle(60), half: { x: 50, y: 1, z: 50 } };
		expect(drive([wall], far, learned).jumps).toBe(0);
		expect(drive([obstacle(14, 11)], far, learned).jumps).toBe(0);
	});
});
