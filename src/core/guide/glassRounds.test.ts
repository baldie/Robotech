import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { cityLayout, type Building, type CityLayout, type Part } from '../city/layout';
import { cityWorld } from '../world/city';
import { occluders } from '../world/occlusion';
import { createHealth } from '../combat/damage';
import { deadlyRoam, pilotKiller, segmentDistance, DEATH } from '../death/death';
import { STEP_MS } from '../loop';
import { GLAUG } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { ALERT, createAlert, sightLine, type Alert } from './alert';
import { paneAt, roundEnd } from './glassRounds';
import type { Lead } from './lead';
import {
	demolishes,
	firesThroughGlass,
	foeGlassEnabled,
	roamRules,
	roamWorld,
	sheltered,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules,
	type RoamShot,
	type RoamWorld
} from './roam';

/**
 * One office block on its own (city/windowSight.test's, moved off the
 * crossing onto a block of cityLayout(7)'s street grid): 30 m square, six
 * storeys, punched windows ('grid': 2 m of glass every 4.5 m along, 1.2 m to
 * 2.9 m up each 4 m storey). Its south wall, z = 50, fronts the boulevard
 * that runs along x at z = 16.6: glass at x = 42, wall at x = 43.75.
 */
const part: Part = {
	x0: 40,
	x1: 70,
	z0: 50,
	z1: 80,
	y0: 0,
	y1: 24,
	shape: 'box',
	facade: 'grid',
	color: 0,
	shops: false
};
const block: Building = {
	lot: { x0: 40, x1: 70, z0: 50, z1: 80 },
	archetype: 'block',
	roof: 'flat' as Building['roof'],
	parts: [part],
	parapet: false
};
const layout: CityLayout = { ...cityLayout(7), buildings: [block] };
const proxies = [box({ x: 55, y: 12, z: 65 }, { x: 15, y: 12, z: 15 })];
const world = roamWorld(layout, proxies);
const solid = roamWorld(layout, proxies, false);

const GLASS_X = 42;
const WALL_X = 43.75;
const WALL_Z = 50;
/** A pilot's soles on storey 2 (floor 8.05 m), 3 m in from the south wall, and their chest. */
const soles = (x: number) => ({ x, y: 8.05, z: WALL_Z + 3 });
const chest = (x: number) => ({ x, y: 8.05 + 1.4, z: WALL_Z + 3 });
/** Out on the boulevard to the south, at a Glaug's height: its line meets storey 2's glass. */
const street = (x: number) => ({
	x,
	y: GLAUG.stand,
	z: layout.streets.find((s) => s.axis === 'x' && s.at > 0 && s.at < WALL_Z)!.at
});
const north = { x: 0, y: 0, z: 1 };

const afoot = (position: { x: number; y: number; z: number }): Quarry => ({
	position,
	afoot: true,
	forward: null
});
const spotted = (at: { x: number; y: number; z: number }): Alert => ({
	...createAlert(),
	state: 'spotted',
	at,
	sees: true
});

function foe(w: RoamWorld, role: Role, position = street(GLASS_X), rules = rulesOf(w)): Lead {
	return startRoam(
		{
			travelled: 0,
			position,
			before: position,
			orientation: lookRotation(north),
			moving: true,
			health: createHealth(role === 'tactical' ? 'grunt' : role === 'boss' ? 'leader' : 'heavy'),
			role,
			...(role === 'boss'
				? {}
				: { walker: { stand: GLAUG.stand, grounded: true, stride: 0, hopMs: 0 } })
		},
		rules,
		7
	);
}

/** The game's rules: death on (its default), so the hunt walks its fire all the way in. */
function rulesOf(w: RoamWorld, extra: Partial<RoamRules> = {}): RoamRules {
	return { ...deadlyRoam(roamRules(w, undefined, null, ALERT)), learned: null, ...extra };
}

/**
 * An officer that has spotted the pilot, stepped `ms` against them where they
 * stand, the run's broken glass carried step to step as core/run carries it.
 */
function fight(
	w: RoamWorld,
	rules: RoamRules,
	at: { x: number; y: number; z: number },
	ms = 20000
) {
	let officer = foe(w, 'officer', street(GLASS_X), rules);
	officer = { ...officer, roam: { ...officer.roam!, alert: spotted(at) } };
	const broken = new Set<string>();
	const shots: RoamShot[] = [];
	for (let t = 0; t < ms; t += STEP_MS) {
		const out = stepRoam(officer, { ...rules, broken: new Set(broken) }, afoot(at), STEP_MS);
		officer = out.lead;
		for (const s of out.shots) {
			if (s.kind !== 'pulse') continue;
			shots.push(s);
			if (s.pane) broken.add(s.pane);
		}
	}
	return { shots, broken };
}

describe('foes and glass (#1391)', () => {
	it('is on by default; ?foeglass=off turns it off', () => {
		expect(foeGlassEnabled('')).toBe(true);
		expect(foeGlassEnabled('?foeglass=off')).toBe(false);
		expect(rulesOf(world).foeGlass).toBe(true);
		expect(world.panes).toBeDefined();
		expect(solid.panes).toBeUndefined();
	});

	describe('a round and a window', () => {
		const from = street(GLASS_X);
		const dir = { x: 0, y: 0, z: 1 };

		it('finds the pane a round strikes, and none on the wall beside it', () => {
			expect(paneAt(world.panes!, { x: GLASS_X, y: 9.5, z: WALL_Z }, dir)).not.toBeNull();
			expect(paneAt(world.panes!, { x: WALL_X, y: 9.5, z: WALL_Z }, dir)).toBeNull();
			// From inside, the same pane faces away: not struck from behind.
			expect(
				paneAt(world.panes!, { x: GLASS_X, y: 9.5, z: WALL_Z }, { x: 0, y: 0, z: -1 })
			).toBeNull();
		});

		it('intact glass stops it, and the pane takes the hit', () => {
			const end = roundEnd(world.occluders, from, chest(GLASS_X), 'enemyRound', {
				panes: world.panes!,
				broken: new Set()
			});
			expect(end.reached).toBe(false);
			expect(end.point.z).toBeCloseTo(WALL_Z, 3);
			expect(end.hit).toBeDefined();
			expect(end.through).toBeUndefined();
		});

		it('broken glass lets it through, to what is inside', () => {
			const pane = paneAt(world.panes!, { x: GLASS_X, y: 9.5, z: WALL_Z }, dir)!;
			const end = roundEnd(world.occluders, from, chest(GLASS_X), 'enemyRound', {
				panes: world.panes!,
				broken: new Set([pane.id])
			});
			expect(end.reached).toBe(true);
			expect(end.point).toEqual(chest(GLASS_X));
			expect(end.hit).toBeUndefined();
			expect(end.through).toEqual([pane.id]);
			// ...and it kills the pilot it was aimed at.
			const shot: RoamShot = {
				from,
				to: end.point,
				travelMs: 100,
				lands: 'world',
				kind: 'pulse',
				through: end.through!
			};
			expect(pilotKiller([shot], [], soles(GLASS_X), DEATH, world.occluders)).not.toBeNull();
			// The same round stopped on the glass does not.
			const stopped: RoamShot = {
				from,
				to: { ...end.point, z: WALL_Z },
				travelMs: 100,
				lands: 'world',
				kind: 'pulse'
			};
			expect(pilotKiller([stopped], [], soles(GLASS_X), DEATH, world.occluders)).toBeNull();
		});

		it('a wall stops it, glass or no glass broken, and nothing breaks', () => {
			const all = new Set(
				world.panes!.near({ x: WALL_X, y: 9.5, z: WALL_Z }, 10).map((p) => p.pane.id)
			);
			const end = roundEnd(world.occluders, street(WALL_X), chest(WALL_X), 'enemyRound', {
				panes: world.panes!,
				broken: all
			});
			expect(end.reached).toBe(false);
			expect(end.point.z).toBeCloseTo(WALL_Z, 3);
			expect(end.hit).toBeUndefined();
		});

		it('without windows (?foeglass=off), every pane stops it as before', () => {
			const end = roundEnd(world.occluders, from, chest(GLASS_X), 'enemyRound', null);
			expect(end.point.z).toBeCloseTo(WALL_Z, 3);
			expect(end.hit).toBeUndefined();
		});

		it('a round entering through broken glass stops on the solid far wall and cannot kill a pilot behind it (#2093)', () => {
			const southPane = paneAt(world.panes!, { x: GLASS_X, y: 10.5, z: WALL_Z }, dir)!;
			expect(southPane).not.toBeNull();
			// Slanted line through the broken south pane (42, 10.5, 50) onto the solid north wall pier (43.75, 10.5, 80), aimed past it.
			expect(
				paneAt(world.panes!, { x: WALL_X, y: 10.5, z: part.z1 }, { x: 0, y: 0, z: -1 })
			).toBeNull();
			const slantFrom = { x: GLASS_X - (WALL_X - GLASS_X), y: 10.5, z: WALL_Z - 30 };
			const beyondWall = { x: WALL_X + (WALL_X - GLASS_X), y: 10.5, z: part.z1 + 30 };
			const end = roundEnd(world.occluders, slantFrom, beyondWall, 'enemyRound', {
				panes: world.panes!,
				broken: new Set([southPane.id])
			});
			expect(end.reached).toBe(false);
			expect(end.point.z).toBeCloseTo(part.z1, 3);
			expect(end.hit).toBeUndefined();
			expect(end.through).toEqual([southPane.id]);
			// Neither a pilot 20 m beyond the solid wall nor one standing right behind it (within footRadius) is killed.
			const shot: RoamShot = {
				from: slantFrom,
				to: end.point,
				travelMs: 100,
				lands: 'world',
				kind: 'pulse',
				through: end.through!
			};
			expect(
				pilotKiller(
					[shot],
					[],
					{ x: WALL_X + (WALL_X - GLASS_X) * (20 / 30), y: 10.5 - 0.9, z: part.z1 + 20 },
					DEATH,
					world.occluders
				)
			).toBeNull();
			expect(
				pilotKiller(
					[shot],
					[],
					{ x: WALL_X, y: 10.5 - 0.9, z: part.z1 + 1 },
					DEATH,
					world.occluders
				)
			).toBeNull();
		});

		it('a round entering through broken glass stops on and breaks an intact far pane, and exits only if the far pane is also broken (#2093)', () => {
			const southPane = paneAt(world.panes!, { x: GLASS_X, y: 10.5, z: WALL_Z }, dir)!;
			const northPane = paneAt(
				world.panes!,
				{ x: GLASS_X, y: 10.5, z: part.z1 },
				{ x: 0, y: 0, z: -1 }
			)!;
			expect(southPane).not.toBeNull();
			expect(northPane).not.toBeNull();
			const beyond = { x: GLASS_X, y: 10.5, z: part.z1 + 30 };

			// Intact far pane stops the round and takes the hit.
			const intact = roundEnd(world.occluders, from, beyond, 'enemyRound', {
				panes: world.panes!,
				broken: new Set([southPane.id])
			});
			expect(intact.reached).toBe(false);
			expect(intact.point.z).toBeCloseTo(part.z1, 3);
			expect(intact.hit).toBe(northPane.id);
			expect(intact.through).toEqual([southPane.id]);

			// Broken far pane lets the round out to the far side and can kill an exposed pilot there.
			const bothBroken = roundEnd(world.occluders, from, beyond, 'enemyRound', {
				panes: world.panes!,
				broken: new Set([southPane.id, northPane.id])
			});
			expect(bothBroken.reached).toBe(true);
			expect(bothBroken.point).toEqual(beyond);
			expect(bothBroken.hit).toBeUndefined();
			expect(bothBroken.through).toEqual([southPane.id, northPane.id]);
			const outShot: RoamShot = {
				from,
				to: bothBroken.point,
				travelMs: 100,
				lands: 'world',
				kind: 'pulse',
				through: bothBroken.through!
			};
			expect(
				pilotKiller(
					[outShot],
					[],
					{ x: GLASS_X, y: 10.5 - 0.9, z: part.z1 + 20 },
					DEATH,
					world.occluders
				)
			).not.toBeNull();
		});

		it('a round entering through broken glass stops on the roof when angled upward (#2093)', () => {
			const southPane = paneAt(world.panes!, { x: GLASS_X, y: 10.5, z: WALL_Z }, dir)!;
			// Enters south pane at (42, 10.5, 50), rises past y1 = 24 before reaching the north wall.
			const lowFrom = { x: GLASS_X, y: 1.5, z: WALL_Z - 15 };
			const highAim = { x: GLASS_X, y: 40.5, z: part.z1 + 20 };
			const end = roundEnd(world.occluders, lowFrom, highAim, 'enemyRound', {
				panes: world.panes!,
				broken: new Set([southPane.id])
			});
			expect(end.reached).toBe(false);
			expect(end.point.y).toBeCloseTo(part.y1, 3);
			expect(end.point.z).toBeLessThan(part.z1);
			expect(end.hit).toBeUndefined();
			expect(end.through).toEqual([southPane.id]);
		});

		it('a round entering through broken glass still stops on an obstacle inside before reaching the far wall (#2093)', () => {
			const southPane = paneAt(world.panes!, { x: GLASS_X, y: 10.5, z: WALL_Z }, dir)!;
			const beyond = { x: GLASS_X, y: 10.5, z: part.z1 + 30 };
			const interiorBody = box({ x: GLASS_X, y: 10.5, z: WALL_Z + 12 }, { x: 2, y: 2, z: 2 });
			const end = roundEnd(
				world.occluders,
				from,
				beyond,
				'enemyRound',
				{ panes: world.panes!, broken: new Set([southPane.id]) },
				[interiorBody]
			);
			expect(end.reached).toBe(false);
			expect(end.point.z).toBeCloseTo(WALL_Z + 10, 3);
			expect(end.hit).toBeUndefined();
			expect(end.through).toEqual([southPane.id]);
		});

		it('does not skip a flush-abutting or closely spaced neighbour behind the far face (#2093)', () => {
			for (const gap of [0, 0.02]) {
				const neighbourPart: Part = {
					...part,
					z0: part.z1 + gap,
					z1: part.z1 + gap + 30,
					facade: 'plain'
				};
				const neighbour: Building = {
					lot: { x0: 40, x1: 70, z0: neighbourPart.z0, z1: neighbourPart.z1 },
					archetype: 'block',
					roof: 'flat' as Building['roof'],
					parts: [neighbourPart],
					parapet: false
				};
				const pairLayout: CityLayout = { ...cityLayout(7), buildings: [block, neighbour] };
				const pairWorld = roamWorld(pairLayout, [
					box({ x: 55, y: 12, z: 65 }, { x: 15, y: 12, z: 15 }),
					box(
						{ x: 55, y: 12, z: (neighbourPart.z0 + neighbourPart.z1) / 2 },
						{ x: 15, y: 12, z: 15 }
					)
				]);
				const southPane = paneAt(pairWorld.panes!, { x: GLASS_X, y: 10.5, z: WALL_Z }, dir)!;
				const northPane = paneAt(
					pairWorld.panes!,
					{ x: GLASS_X, y: 10.5, z: part.z1 },
					{ x: 0, y: 0, z: -1 }
				)!;
				const pastBoth = { x: GLASS_X, y: 10.5, z: neighbourPart.z1 + 20 };

				// Pulse 1: with a flush seam (gap = 0), stops without breaking the buried seam pane;
				// with a narrow gap (0.02 m), breaks the far pane on block 1 and stops.
				const pulse1 = roundEnd(pairWorld.occluders, from, pastBoth, 'enemyRound', {
					panes: pairWorld.panes!,
					broken: new Set([southPane.id])
				});
				expect(pulse1.reached).toBe(false);
				expect(pulse1.point.z).toBeCloseTo(part.z1, 3);
				if (gap === 0) expect(pulse1.hit).toBeUndefined();
				else expect(pulse1.hit).toBe(northPane.id);

				// Pulse 2: even with the far pane marked broken, the solid neighbour stops the round.
				const pulse2 = roundEnd(pairWorld.occluders, from, pastBoth, 'enemyRound', {
					panes: pairWorld.panes!,
					broken: new Set([southPane.id, northPane.id])
				});
				expect(pulse2.reached).toBe(false);
				expect(pulse2.point.z).toBeCloseTo(neighbourPart.z0, 3);
			}
		});

		it('breaks an intact far pane when aimed right onto the far wall face (#2093)', () => {
			const southPane = paneAt(world.panes!, { x: GLASS_X, y: 10.5, z: WALL_Z }, dir)!;
			const northPane = paneAt(
				world.panes!,
				{ x: GLASS_X, y: 10.5, z: part.z1 },
				{ x: 0, y: 0, z: -1 }
			)!;
			const onFarWall = { x: GLASS_X, y: 10.5, z: part.z1 };
			const end = roundEnd(world.occluders, from, onFarWall, 'enemyRound', {
				panes: world.panes!,
				broken: new Set([southPane.id])
			});
			expect(end.reached).toBe(false);
			expect(end.hit).toBe(northPane.id);
		});

		it('pilotKiller still kills a standing pilot when a through round lands on the open street within footRadius (#2093)', () => {
			const city = cityLayout(0);
			const cityOcc = occluders(cityWorld(city));
			const streetZ = city.streets.find((s) => s.axis === 'x' && s.at > 0)!.at;
			const streetX = city.streets.find((s) => s.axis === 'z' && s.at > 0)!.at;
			const soles = { x: streetX, y: 0, z: streetZ };
			const shotFrom = { x: streetX, y: 6, z: streetZ - 8 };
			const shotTo = { x: streetX, y: 0, z: streetZ - 1 };
			const direct: RoamShot = {
				from: shotFrom,
				to: shotTo,
				travelMs: 100,
				lands: 'world',
				kind: 'pulse'
			};
			const viaGlass: RoamShot = { ...direct, through: ['0.0.0.20.184'] };
			expect(pilotKiller([direct], [], soles, DEATH, cityOcc)).not.toBeNull();
			expect(pilotKiller([viaGlass], [], soles, DEATH, cityOcc)).not.toBeNull();
		});
	});

	describe('the officer at a window', () => {
		it('the pose: the pilot is under the roof, and seen from the street through storey 2’s glass', () => {
			expect(sheltered(world, soles(GLASS_X))).toBe(true);
			expect(sightLine(world, street(GLASS_X), chest(GLASS_X))).toBe('window');
			expect(
				firesThroughGlass(rulesOf(world), 'officer', spotted(chest(GLASS_X)), afoot(soles(GLASS_X)))
			).toBe(true);
			// Only the officer, only seeing, only with the rule on.
			const seen = spotted(chest(GLASS_X));
			expect(firesThroughGlass(rulesOf(world), 'tactical', seen, afoot(soles(GLASS_X)))).toBe(
				false
			);
			expect(
				firesThroughGlass(
					rulesOf(world),
					'officer',
					{ ...seen, sees: false },
					afoot(soles(GLASS_X))
				)
			).toBe(false);
			expect(
				firesThroughGlass(
					rulesOf(world, { foeGlass: false }),
					'officer',
					seen,
					afoot(soles(GLASS_X))
				)
			).toBe(false);
		});

		it('fires on a pilot it sees through intact glass: the glass breaks, and later rounds come in', () => {
			const { shots, broken } = fight(world, rulesOf(world), soles(GLASS_X));
			expect(shots.length).toBeGreaterThan(0);
			// The first rounds stop on the glass and break it...
			expect(shots.some((s) => s.pane)).toBe(true);
			expect(broken.size).toBeGreaterThan(0);
			// ...and once it is broken, rounds fly in through it.
			expect(shots.some((s) => s.through?.length && s.to.z > WALL_Z + 0.5)).toBe(true);
		});

		it('holds its fire with no sight of the pilot', () => {
			// No window shows them (?windowsight=off): every building a solid box to its eyes.
			expect(fight(solid, rulesOf(solid), soles(GLASS_X)).shots).toEqual([]);
		});

		it('held its fire before (?foeglass=off), sight or no sight', () => {
			expect(fight(world, rulesOf(world, { foeGlass: false }), soles(GLASS_X)).shots).toEqual([]);
		});
	});

	describe('only the boss brings a building down', () => {
		it('demolishes: the boss and the lone intruder; with the rule off, any', () => {
			const r = rulesOf(world);
			expect(demolishes(r, 'boss')).toBe(true);
			expect(demolishes(r, undefined)).toBe(true);
			expect(demolishes(r, 'tactical')).toBe(false);
			expect(demolishes(r, 'officer')).toBe(false);
			expect(demolishes({ foeGlass: false }, 'tactical')).toBe(true);
		});
	});

	describe('opening hunt bursts do not terminate in mid-air (#3637)', () => {
		function firstBurstFor(
			role: Role,
			from: { x: number; y: number; z: number },
			quarry: Quarry,
			glass = false
		) {
			const rules = rulesOf(world);
			let lead: Lead = startRoam(
				{
					travelled: 0,
					position: from,
					before: from,
					orientation: lookRotation(north),
					moving: true,
					health: createHealth(role === 'boss' ? 'leader' : 'heavy'),
					role,
					...(role === 'boss'
						? {}
						: { walker: { stand: GLAUG.stand, grounded: true, stride: 0, hopMs: 60_000 } })
				},
				rules,
				7
			);
			lead = {
				...lead,
				roam: {
					...lead.roam!,
					alert: {
						...createAlert(),
						state: 'spotted',
						at: quarry.position,
						sees: true,
						...(glass ? { glass: true } : {})
					}
				}
			};
			const shots: RoamShot[] = [];
			for (let t = 0; t < 5000 && shots.length < 10; t += STEP_MS) {
				const out = stepRoam(lead, rules, quarry, STEP_MS);
				lead = out.lead;
				for (const s of out.shots) if (s.kind === 'pulse') shots.push(s);
			}
			return shots;
		}

		it('officer firing at a 2nd-storey pilot through a window does not burst opening rounds in empty mid-air outside the facade', () => {
			const shots = firstBurstFor('officer', street(GLASS_X), afoot(soles(GLASS_X)), true);
			expect(shots.length).toBeGreaterThan(0);
			const midAir = shots.filter(
				(s) => s.lands === 'world' && s.to.z < WALL_Z - 0.5 && s.to.y > 0.5
			);
			expect(midAir).toEqual([]);
			// Rounds that miss past the edge of the lone block into empty air terminate without a world impact.
			const missedPast = shots.filter((s) => s.to.x < part.x0 - 0.5 && s.to.y > 0.5);
			for (const s of missedPast) expect(s.lands).toBe('none');
		});

		it('officer centred on the glazed facade reaches the building on its opening burst instead of stopping short in mid-air', () => {
			// Mid-facade window at x = 55.5: opening burst sweeps across the south wall at z = 50.
			const midX = 55.5;
			const shots = firstBurstFor('officer', street(midX), afoot(soles(midX)), true);
			expect(shots.length).toBeGreaterThan(0);
			const midAir = shots.filter(
				(s) => s.lands === 'world' && s.to.z < WALL_Z - 0.5 && s.to.y > 0.5
			);
			expect(midAir).toEqual([]);
			expect(shots.some((s) => s.lands === 'world' && Math.abs(s.to.z - WALL_Z) < 0.1)).toBe(true);
		});

		it('rooftop pilot hunted from the street: upward opening rounds do not burst in mid-air off the roof edge', () => {
			const rooftop = { x: 55, y: part.y1, z: WALL_Z + 2 };
			const shots = firstBurstFor('officer', street(55), afoot(rooftop));
			expect(shots.length).toBeGreaterThan(0);
			const midAir = shots.filter(
				(s) => s.lands === 'world' && s.to.z < WALL_Z - 0.5 && s.to.y > 0.5
			);
			expect(midAir).toEqual([]);
			expect(shots.some((s) => s.lands === 'none')).toBe(true);
		});

		it('rooftop pilot hunted from above: downward opening rounds carry on to the facade or street instead of stopping at roof height in mid-air', () => {
			const rooftop = { x: 55, y: part.y1, z: WALL_Z + 2 };
			const aloft = { x: 55, y: 80, z: street(55).z };
			const shots = firstBurstFor('boss', aloft, afoot(rooftop));
			expect(shots.length).toBeGreaterThan(0);
			const midAir = shots.filter(
				(s) => s.lands === 'world' && s.to.z < WALL_Z - 0.5 && s.to.y > 0.5
			);
			expect(midAir).toEqual([]);
		});

		it('machine in open air: rounds flying past into empty sky carry lands: none instead of popping mid-air world impacts', () => {
			const highCraft: Quarry = {
				position: { x: 55, y: 90, z: street(55).z + 40 },
				afoot: false,
				forward: { x: 0, y: 0, z: -1 }
			};
			const shots = firstBurstFor('officer', street(55), highCraft);
			expect(shots.length).toBeGreaterThan(0);
			const sky = shots.filter((s) => s.to.y > part.y1 + 1);
			expect(sky.length).toBeGreaterThan(0);
			for (const s of sky) expect(s.lands).toBe('none');
		});
	});

	describe('an elevated pilot’s opening bursts miss across the line of fire (#3637)', () => {
		/**
		 * The bursts an officer's or the boss's hunt lays wide of the pilot: five of
		 * 5 m steps in from 26 m, or two of 7 m from 14 m, still wider than
		 * `footRadius` at the shortest range (guide/skill, aimCone `missScale`).
		 */
		const WIDE = { officer: 5, boss: 2 } as const;

		/**
		 * A foe hunting a pilot who stands still, stepped until a round kills them:
		 * how near each round of a wide burst passes their middle, and the burst that
		 * killed. The run's broken glass is carried step to step, as core/run does.
		 */
		function hunted(
			role: keyof typeof WIDE,
			from: { x: number; y: number; z: number },
			at: { x: number; y: number; z: number },
			seed: number,
			held = false
		) {
			const rules = rulesOf(world);
			const start = foe(world, role, from, rules);
			let lead: Lead = {
				...start,
				roam: { ...start.roam!, seed, alert: spotted(at) }
			};
			const middle = { x: at.x, y: at.y + 0.9, z: at.z };
			const broken = new Set<string>();
			const close: { seed: number; burst: number; by: number }[] = [];
			let wide = 0;
			for (let t = 0; t < 20000; t += STEP_MS) {
				const out = stepRoam(lead, { ...rules, broken: new Set(broken) }, afoot(at), STEP_MS);
				lead = held ? { ...out.lead, position: from, before: from } : out.lead;
				const burst = lead.roam!.bursts;
				const pulses = out.shots.filter((s) => s.kind === 'pulse');
				for (const s of pulses) {
					if (s.pane) broken.add(s.pane);
					if (burst > WIDE[role]) continue;
					wide++;
					const by = segmentDistance(s.from, s.to, middle);
					if (by <= DEATH.footRadius) close.push({ seed, burst, by });
				}
				if (pilotKiller(pulses, [], at, DEATH, world.occluders))
					return { close, wide, killed: burst };
			}
			return { close, wide, killed: null };
		}

		const seeds = Array.from({ length: 60 }, (_, i) => 1000 + i * 7919);

		it.each([
			['a window, from the street', 'officer', street(GLASS_X), soles(GLASS_X), false],
			[
				'a window, from the street, held in place',
				'officer',
				street(GLASS_X),
				soles(GLASS_X),
				true
			],
			[
				'a window, held right under it',
				'officer',
				{ x: GLASS_X, y: GLAUG.stand, z: WALL_Z - 6 },
				soles(GLASS_X),
				true
			],
			[
				'a roof, held level with it',
				'boss',
				{ x: 55, y: part.y1, z: street(55).z },
				{ x: 55, y: part.y1, z: WALL_Z + 2 },
				true
			]
		] as const)(
			'at %s, over many seeds: none passes within footRadius',
			(_, role, from, at, held) => {
				const runs = seeds.map((seed) => hunted(role, from, at, seed, held));
				expect(runs.every((r) => r.wide > 0)).toBe(true);
				expect(runs.flatMap((r) => r.close)).toEqual([]);
				// The walk still comes in: the bursts after them kill.
				expect(runs.filter((r) => r.killed !== null).length).toBeGreaterThan(seeds.length / 2);
			}
		);
	});
});
