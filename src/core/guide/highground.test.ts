import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { GLAUG_BOOSTERS } from '../mind/boosters';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import {
	HIGHGROUND,
	createPerch,
	highGroundEnabled,
	highOf,
	stepPerch,
	type High,
	type Perch
} from './highground';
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

const boss = HIGHGROUND.boss!;
const officer = HIGHGROUND.officer!;

/** Steps a perch `ms` against a wall `wall` metres high (a line from `lift` >= wall). */
function hold(was: Perch, high: High, wall: number, ms: number, active = true) {
	let p = was;
	let looks = 0;
	for (let k = 0; k < Math.round(ms / STEP_MS); k++)
		p = stepPerch(p, {
			high,
			active,
			clear: (lift) => {
				looks++;
				return lift >= wall;
			},
			dtMs: STEP_MS
		});
	return { perch: p, looks };
}

describe('high ground: who takes it (#1150)', () => {
	it('a row per unit type: the boss climbs, the Glaug pops up, the Regult cannot', () => {
		expect(HIGHGROUND.tactical).toBeNull();
		expect(officer.style).toBe('pop');
		expect(boss.style).toBe('climb');
		expect(boss.max).toBeGreaterThan(officer.max);
		// No role (a run without waves): the flyer's.
		expect(highOf(HIGHGROUND, undefined)).toBe(boss);
		expect(highOf(HIGHGROUND, 'tactical')).toBeNull();
	});

	it("the Glaug's rise is within its boosters' reach", () => {
		// It gets there inside half its hover time, so it has the rest to shoot in.
		const h = GLAUG_BOOSTERS.hover!;
		expect(officer.max / h.climb).toBeLessThan(h.ms / 1000 / 2);
	});

	it('is standard; ?highground=off is the kill switch', () => {
		expect(highGroundEnabled('')).toBe(true);
		expect(highGroundEnabled('?highground=off')).toBe(false);
		expect(highGroundEnabled('?highground=0')).toBe(false);
	});
});

describe('the perch (#1150)', () => {
	it('with a line, it stays down', () => {
		expect(hold(createPerch(), boss, 0, 5000).perch.lift).toBe(0);
	});

	it('cover holds for a while: blocked, it waits `afterMs` before it goes up', () => {
		expect(hold(createPerch(), boss, 30, boss.afterMs - 300).perch.lift).toBe(0);
		expect(hold(createPerch(), boss, 30, boss.afterMs + 400).perch.lift).toBeGreaterThan(0);
	});

	it('it rises to the lowest rung that gives a line, no higher', () => {
		const up = hold(createPerch(), boss, 30, 4000).perch.lift;
		expect(up).toBeGreaterThanOrEqual(30);
		expect(up).toBeLessThan(30 + boss.step);
	});

	it('nothing in reach gives a line: it does not climb at all', () => {
		expect(hold(createPerch(), boss, boss.max + 50, 10000).perch.lift).toBe(0);
		expect(hold(createPerch(), officer, officer.max + 1, 10000).perch.lift).toBe(0);
	});

	it('it settles a rung at a time as lower lines open, down to the street', () => {
		let p = hold(createPerch(), boss, 60, 4000).perch;
		const drops: number[] = [];
		for (let k = 0; k < 600 && p.lift > 0; k++) {
			const next = stepPerch(p, { high: boss, active: true, clear: () => true, dtMs: STEP_MS });
			if (next.lift !== p.lift) drops.push(p.lift - next.lift);
			p = next;
		}
		expect(p.lift).toBe(0);
		expect(drops.length).toBeGreaterThan(2);
		expect(drops.every((d) => d === boss.step)).toBe(true);
		// It stops at the lowest rung that still has a line.
		const up = hold(createPerch(), boss, 60, 4000).perch;
		const lower = hold(up, boss, 20, 5000).perch.lift;
		expect(lower).toBeGreaterThanOrEqual(20);
		expect(lower).toBeLessThan(20 + boss.step);
	});

	it('the wall grows: already up, it looks higher at once', () => {
		const up = hold(createPerch(), boss, 30, 4000).perch;
		const higher = hold(up, boss, 70, boss.lookMs + STEP_MS).perch;
		expect(higher.lift).toBeGreaterThanOrEqual(70);
	});

	it('upper line closes while a lower rung stays clear: drops to the lower rung, not 0 (#2148)', () => {
		const armour = HIGHGROUND.armour!;
		const cases = [
			{ high: boss, wasLift: 28, clearLift: 14 },
			{ high: boss, wasLift: boss.max, clearLift: 14 },
			{ high: officer, wasLift: 24, clearLift: 12 },
			{ high: armour, wasLift: 80, clearLift: 20 }
		];
		for (const { high, wasLift, clearLift } of cases) {
			const next = stepPerch(
				{ lift: wasLift, blockedMs: 0, lookMs: 0 },
				{ high, active: true, clear: (l) => l === clearLift, dtMs: STEP_MS }
			);
			expect(next.lift).toBe(clearLift);
		}
	});

	it('off the hunt it is down, and the wait starts over', () => {
		const up = hold(createPerch(), boss, 30, 4000).perch;
		const off = hold(up, boss, 30, STEP_MS, false).perch;
		expect(off.lift).toBe(0);
		expect(off.blockedMs).toBe(0);
	});

	it('it looks only every `lookMs`: a line through the city is not free', () => {
		const out = hold(createPerch(), boss, 0, 1000);
		expect(out.looks).toBeLessThanOrEqual(Math.ceil(1000 / boss.lookMs) + 1);
	});
});

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
/** #411's rules: it always knows where you are, so a Veritech is charged at once. */
const standard: RoamRules = { ...roamRules(world), learned: null, whim: 1 };
const off: RoamRules = { ...standard, highground: null };
/** Where the boss hunts: her own height since she flies higher (#1331). */
const BOSS_HUNT = ROAM.boss.height.hunt;

/**
 * A foe on a street and a machine low behind something, inside the foe's
 * stand-off: no line from the street or from where a flyer hunts, a line
 * from `rise` metres up.
 */
function scene(rise: (at: Vec3) => Vec3[], flyer = true) {
	for (let i = 1; i < world.xs.length - 1; i++)
		for (let j = 1; j < world.zs.length - 1; j++)
			for (const [dx, dz] of [
				[110, 70],
				[-110, 70],
				[60, 110],
				[-60, 110],
				[40, 60],
				[-40, 60],
				[0, 120]
			] as const) {
				const at = { x: world.xs[i]!, y: 0, z: world.zs[j]! };
				for (const y of [14, 4]) {
					const quarry: Quarry = {
						position: { x: at.x + dx, y, z: at.z + dz },
						afoot: false,
						forward: { x: 0, y: 0, z: 1 }
					};
					const low = { ...at, y: REGULT.stand };
					const flying = { ...at, y: BOSS_HUNT };
					if (inLine(world, low, quarry) || (flyer && inLine(world, flying, quarry))) continue;
					if (rise(at).some((from) => inLine(world, from, quarry))) return { at, quarry };
				}
			}
	throw new Error('no such corner in this city');
}

function foe(role: Role, rules: RoamRules, at: { x: number; y: number; z: number }): Lead {
	const walks = role !== 'boss';
	const start = { ...at, y: walks ? REGULT.stand : BOSS_HUNT };
	return startRoam(
		{
			travelled: 0,
			position: start,
			before: start,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			banked: lookRotation({ x: 0, y: 0, z: 1 }),
			health: createHealth('heavy'),
			role,
			...(walks
				? {
						walker: {
							stand: REGULT.stand,
							stride: 0,
							grounded: true,
							hopMs: 99999,
							...(role === 'officer' ? { boosters: GLAUG_BOOSTERS, hover: 1 } : {})
						}
					}
				: {})
		} as unknown as Lead,
		rules
	);
}

function fight(lead: Lead, rules: RoamRules, quarry: Quarry, seconds: number) {
	let now = lead;
	let top = now.position.y;
	let shots = 0;
	for (let k = 0; k < Math.round((seconds * 1000) / STEP_MS); k++) {
		const step = stepRoam(now, rules, quarry, STEP_MS);
		now = step.lead;
		top = Math.max(top, now.position.y);
		shots += step.shots.length;
	}
	return { lead: now, top, shots };
}

describe('a foe at large takes the high ground (#1150)', () => {
	const { at, quarry } = scene((p) => [{ ...p, y: BOSS_HUNT + 84 }]);

	it('the rules carry it by default', () => {
		expect(roamRules(world).highground).toBe(HIGHGROUND);
	});

	it('the boss, its line blocked by a building, climbs over it and fires', () => {
		const out = fight(foe('boss', standard, at), standard, quarry, 14);
		expect(out.lead.roam!.perch!.lift).toBeGreaterThan(0);
		expect(out.top).toBeGreaterThan(BOSS_HUNT + 10);
		expect(out.shots).toBeGreaterThan(0);
	});

	it('switched off, it stays at its height with its guns quiet', () => {
		const out = fight(foe('boss', off, at), off, quarry, 14);
		expect(out.lead.roam!.perch).toBeUndefined();
		expect(out.top).toBeLessThan(BOSS_HUNT + 10);
		expect(out.shots).toBe(0);
	});

	it('the Regult keeps the street', () => {
		const out = fight(foe('tactical', standard, at), standard, quarry, 10);
		expect(out.lead.roam!.perch).toBeUndefined();
	});

	it('is the same fight twice: seeded, no clock', () => {
		const a = fight(foe('boss', standard, at), standard, quarry, 8).lead;
		const b = fight(foe('boss', standard, at), standard, quarry, 8).lead;
		expect(a.position).toEqual(b.position);
	});
});

describe('the Glaug pops up on its boosters (#1150)', () => {
	// Something low in the way: no line from its feet, one from 12 to 24 m up.
	const { at, quarry } = scene(
		(p) => [12, 18, 24].map((y) => ({ ...p, y: REGULT.stand + y })),
		false
	);

	it('its line blocked by something low, it rises over it, fires, and comes back down', () => {
		const start = foe('officer', standard, at);
		let now = start;
		let top = 0;
		let shots = 0;
		let hovered = false;
		let landedAgain = false;
		for (let k = 0; k < 60 * 14; k++) {
			const step = stepRoam(now, standard, quarry, STEP_MS);
			now = step.lead;
			const feet = now.position.y - REGULT.stand;
			top = Math.max(top, feet);
			shots += step.shots.length;
			hovered ||= !!now.walker!.hovering;
			if (hovered && now.walker!.grounded) landedAgain = true;
		}
		expect(hovered).toBe(true);
		expect(top).toBeGreaterThan(8);
		expect(top).toBeLessThan(HIGHGROUND.officer!.max + GLAUG_BOOSTERS.hover!.clear + 6);
		expect(shots).toBeGreaterThan(0);
		// Its hover time runs out: it is not a flyer.
		expect(landedAgain).toBe(true);
	});

	it('switched off, it keeps its feet on the street', () => {
		const out = fight(foe('officer', off, at), off, quarry, 14);
		expect(out.top).toBeLessThan(REGULT.stand + 8);
	});

	it('the Regult, in the same spot, has only its hop', () => {
		const out = fight(foe('tactical', standard, at), standard, quarry, 14);
		expect(out.lead.roam!.perch).toBeUndefined();
		expect(out.lead.walker!.hovering ?? false).toBe(false);
	});
});
