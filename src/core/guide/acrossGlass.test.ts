import { describe, expect, it } from 'vitest';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { box } from '../collision/proxy';
import { cityLayout, type Building, type CityLayout, type Part } from '../city/layout';
import { createHealth } from '../combat/damage';
import { DEATH, deadlyRoam, pilotKiller } from '../death/death';
import { STEP_MS } from '../loop';
import { mindWorld, sightLine as mindSight } from '../mind/world';
import { GLAUG } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { ALERT, createAlert, glimpse, sightLine, stepAlert, type Alert } from './alert';
import { cityRoam } from './cityRoam';
import { paneAt, roundEnd, type Windows } from './glassRounds';
import type { Lead } from './lead';
import {
	aimsAcrossGlass,
	demolishes,
	firesThroughGlass,
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules,
	type RoamShot,
	type RoamWorld
} from './roam';
import { skilled } from './skill';

/**
 * Seeing into and through glass buildings (#2353). glassRounds.test's office
 * block on its own: 30 m square (x 40-70, z 50-80), six storeys, punched
 * windows ('grid'). Its south wall (z = 50) fronts the boulevard at z = 16.6;
 * its north wall (z = 80) faces open ground to the next street at z = 141.5.
 * Storey 2's glass runs 9.2-10.9 m up; a Glaug's eye is at 10.5 m.
 *
 * Along x, glass on the south wall at 41-43, 45.5-47.5, 50-52 …; on the north
 * wall at 41-42, 44.5-46.5, 49-51 … So x = 42 is glass on both, straight
 * through; x = 47 is glass on the south and wall on the north (an opaque far
 * facade); and a line through (46, 50) and (50, 80) is an oblique one, in a
 * window and out an offset one.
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
const blockBox = box({ x: 55, y: 12, z: 65 }, { x: 15, y: 12, z: 15 });
/** A solid pillar inside, on the straight line at x = 42: structure, not the building's glass. */
const pillar = box({ x: 42, y: 12, z: 65 }, { x: 0.6, y: 12, z: 0.6 });
const world = roamWorld(layout, [blockBox]);
const pillared = roamWorld(layout, [blockBox, pillar]);
const solid = roamWorld(layout, [blockBox], false);

const EYE_Y = GLAUG.stand;
const STREET_Z = layout.streets.find((s) => s.axis === 'x' && s.at > 0 && s.at < 50)!.at;
const BEYOND_Z = 120;
const eye = (x: number) => ({ x, y: EYE_Y, z: STREET_Z });
/** The machine hovering out past the north wall, level with the eye. */
const beyond = (x: number) => ({ x, y: EYE_Y, z: BEYOND_Z });
/** The oblique line, in at (46, 50) and out at (50, 80). */
const slant = (z: number) => 46 + ((z - 50) * 4) / 30;
const north = { x: 0, y: 0, z: 1 };

const machine = (position: { x: number; y: number; z: number }): Quarry => ({
	position,
	afoot: false,
	forward: { x: 0, y: 0, z: -1 }
});

describe('sight through a glass building (#2353)', () => {
	it('the test block is glass and wall where it says', () => {
		const south = (x: number) => paneAt(world.panes!, { x, y: 10, z: 50 }, north);
		const northPane = (x: number) =>
			paneAt(world.panes!, { x, y: 10, z: 80 }, { x: 0, y: 0, z: -1 });
		expect(south(42)).not.toBeNull();
		expect(northPane(42)).not.toBeNull();
		expect(south(47)).not.toBeNull();
		expect(northPane(47)).toBeNull();
		expect(south(46)).not.toBeNull();
		expect(northPane(50)).not.toBeNull();
	});

	it('sees across, straight and oblique, in one window and out another', () => {
		expect(sightLine(world, eye(42), beyond(42))).toBe('across');
		expect(sightLine(world, eye(slant(STREET_Z)), beyond(slant(BEYOND_Z)))).toBe('across');
		// The learned mind's eyes too: 2, through glass.
		const mind = mindWorld(layout);
		const [a, b] = [eye(42), beyond(42)];
		expect(mindSight(mind, a.x, a.y, a.z, b.x, b.y, b.z)).toBe(2);
	});

	it('not out through the opaque part of the far facade', () => {
		expect(sightLine(world, eye(47), beyond(47))).toBe('blocked');
		const mind = mindWorld(layout);
		const [a, b] = [eye(47), beyond(47)];
		expect(mindSight(mind, a.x, a.y, a.z, b.x, b.y, b.z)).toBe(0);
	});

	it('not from one storey to another: the slab is in the way', () => {
		expect(sightLine(world, eye(42), { ...beyond(42), y: 22 })).toBe('blocked');
	});

	it('not over the roof and down: a line over it is clear, as ever', () => {
		expect(sightLine(world, { ...eye(42), y: 40 }, { ...beyond(42), y: 40 })).toBe('clear');
	});

	it('not through a solid pillar inside, though both windows line up', () => {
		expect(sightLine(pillared, eye(42), beyond(42))).toBe('blocked');
		// The oblique line misses the pillar.
		expect(sightLine(pillared, eye(slant(STREET_Z)), beyond(slant(BEYOND_Z)))).toBe('across');
	});

	it('not into a part that abuts the far wall: a seam is no window', () => {
		const behind: Part = { ...part, z0: 80, z1: 110 };
		const twin: Building = {
			...block,
			lot: { x0: 40, x1: 70, z0: 80, z1: 110 },
			parts: [behind]
		};
		const two: CityLayout = { ...layout, buildings: [block, twin] };
		const w = roamWorld(two, [blockBox, box({ x: 55, y: 12, z: 95 }, { x: 15, y: 12, z: 15 })]);
		expect(sightLine(w, eye(42), beyond(42))).toBe('blocked');
	});

	it('with ?windowsight=off every building is a solid box again', () => {
		expect(sightLine(solid, eye(42), beyond(42))).toBe('blocked');
	});

	it('a target inside is still a window, never across', () => {
		const inside = { x: 42, y: EYE_Y, z: 53 };
		expect(sightLine(world, eye(42), inside)).toBe('window');
	});
});

describe('its eyes on a machine beyond the glass (#2353)', () => {
	const facing = lookRotation(north);
	const seen = (w: RoamWorld, at: { x: number; y: number; z: number }) =>
		glimpse(w, eye(42), facing, { position: at, afoot: false });

	it('a glimpse through glass says so; in the open it is plain', () => {
		expect(seen(world, beyond(42))).toBe('glass');
		expect(seen(world, { x: 20, y: EYE_Y, z: 60 })).toBe('open');
		expect(seen(pillared, beyond(42))).toBeNull();
		// Range and its cone hold: past its sight, nothing.
		expect(seen(world, { x: 42, y: EYE_Y, z: STREET_Z + ALERT.sight.machine + 20 })).toBeNull();
	});

	it('spots it in the usual time, keeps the last place it saw it, and finds it again', () => {
		let alert: Alert = createAlert();
		const step = (w: RoamWorld, at: { x: number; y: number; z: number }) => {
			alert = stepAlert(alert, w, eye(42), facing, { position: at, afoot: false }, STEP_MS).alert;
		};
		// Not on the first glimpse: it takes spotMs, as in the open.
		step(pillared, beyond(slant(BEYOND_Z)));
		expect(alert.state).toBe('unaware');
		for (let t = 0; t < ALERT.spotMs + 200; t += STEP_MS) step(pillared, beyond(55));
		expect(alert.state).toBe('spotted');
		expect(alert.sees).toBe(true);
		expect(alert.glass).toBe(true);
		expect(alert.at).toEqual(beyond(55));
		// Behind the pillar: no sight, and it does not follow the machine moving behind it.
		for (let t = 0; t < 500; t += STEP_MS) step(pillared, beyond(42));
		expect(alert.sees).toBe(false);
		expect(alert.glass).toBeUndefined();
		// Its last look before the pillar (looks come every ALERT.lookMs) is where it keeps it.
		const last = alert.at;
		for (let t = 0; t < 500; t += STEP_MS) step(pillared, { ...beyond(42), x: 42.3 });
		expect(alert.at).toEqual(last);
		// Out of sight long enough, it searches where it last had it.
		for (let t = 0; t < ALERT.lostMs; t += STEP_MS) step(pillared, beyond(42));
		expect(alert.state).toBe('heard');
		expect(alert.at).toEqual(last);
		// Back in a window's line: seen again.
		for (let t = 0; t < ALERT.spotMs + 200; t += STEP_MS) step(pillared, beyond(55));
		expect(alert.state).toBe('spotted');
		expect(alert.glass).toBe(true);
	});
});

describe('rounds through both windows (#2349 rules)', () => {
	const southPane = paneAt(world.panes!, { x: 42, y: EYE_Y, z: 50 }, north)!;
	const windows = (broken: string[]): Windows => ({
		panes: world.panes!,
		broken: new Set(broken)
	});
	const shoot = (from: { x: number; y: number; z: number }, broken: string[], w = world) =>
		roundEnd(w.occluders, from, beyond(from.x), 'enemyRound', windows(broken));

	it('the near pane on the straight line is the one it meets', () => {
		expect(southPane).not.toBeNull();
	});

	it('intact: the near pane takes the round, and breaks; nothing gets in free', () => {
		const end = shoot(eye(42), []);
		expect(end.reached).toBe(false);
		expect(end.point.z).toBeCloseTo(50, 3);
		expect(end.hit).toBe(southPane.id);
	});

	it('mixed: in through the broken near pane, the intact far one takes the next', () => {
		const end = shoot(eye(42), [southPane.id]);
		expect(end.reached).toBe(false);
		expect(end.point.z).toBeCloseTo(80, 3);
		expect(end.through).toEqual([southPane.id]);
		expect(end.hit).toBeDefined();
		expect(end.hit).not.toBe(southPane.id);
		// Broken, the far pane lets the next round out, all the way to the machine.
		const out = shoot(eye(42), [southPane.id, end.hit!]);
		expect(out.reached).toBe(true);
		expect(out.through).toEqual([southPane.id, end.hit]);
	});

	it('oblique, through offset windows, the same', () => {
		const from = eye(slant(STREET_Z));
		const to = beyond(slant(BEYOND_Z));
		const first = roundEnd(world.occluders, from, to, 'enemyRound', windows([]));
		expect(first.point.z).toBeCloseTo(50, 3);
		const second = roundEnd(world.occluders, from, to, 'enemyRound', windows([first.hit!]));
		expect(second.point.z).toBeCloseTo(80, 3);
		const last = roundEnd(
			world.occluders,
			from,
			to,
			'enemyRound',
			windows([first.hit!, second.hit!])
		);
		expect(last.reached).toBe(true);
		expect(last.through).toHaveLength(2);
	});

	it('a clear eye is not a clear muzzle: a gun off to the side meets the wall', () => {
		// The eye sees across at x = 42; a gun 1.75 m over, at x = 43.75, is behind the pier.
		expect(sightLine(world, eye(42), beyond(42))).toBe('across');
		const all = world.panes!.near({ x: 43.75, y: EYE_Y, z: 50 }, 10).map((p) => p.pane.id);
		const end = shoot(eye(43.75), all);
		expect(end.reached).toBe(false);
		expect(end.point.z).toBeCloseTo(50, 3);
		expect(end.hit).toBeUndefined();
	});

	it('every pane broken, the pillar still stops it', () => {
		const all = [50, 80].flatMap((z) =>
			world.panes!.near({ x: 42, y: EYE_Y, z }, 6).map((p) => p.pane.id)
		);
		const end = shoot(eye(42), all, pillared);
		expect(end.reached).toBe(false);
		expect(end.point.z).toBeCloseTo(64.4, 3);
	});
});

/** The game's rules: death on (its default), so a hunt walks its fire all the way in. */
function rulesOf(w: RoamWorld, extra: Partial<RoamRules> = {}): RoamRules {
	return { ...deadlyRoam(roamRules(w, undefined, null, ALERT)), learned: null, ...extra };
}

function foe(role: Role, rules: RoamRules): Lead {
	const position = eye(42);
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

/**
 * A foe that has spotted the quarry, stepped `ms` against it where it is, the
 * run's broken glass carried step to step as core/run carries it. Each pulse
 * round is kept with whether its foe saw the quarry only through glass then.
 */
function fight(w: RoamWorld, role: Role, quarry: Quarry, ms = 12000) {
	const rules = rulesOf(w);
	let lead = foe(role, rules);
	lead = {
		...lead,
		roam: {
			...lead.roam!,
			alert: { ...createAlert(), state: 'spotted', at: quarry.position, sees: true }
		}
	};
	const broken = new Set<string>();
	const shots: { shot: RoamShot; glassOnly: boolean }[] = [];
	for (let t = 0; t < ms; t += STEP_MS) {
		const out = stepRoam(lead, { ...rules, broken: new Set(broken) }, quarry, STEP_MS);
		lead = out.lead;
		const a = lead.roam?.alert;
		const glassOnly = !!a?.sees && !!a.glass;
		for (const s of out.shots) {
			if (s.kind !== 'pulse') continue;
			shots.push({ shot: s, glassOnly });
			if (s.pane) broken.add(s.pane);
		}
	}
	return { shots, broken, lead };
}

describe('what it does with a sighting through glass (#2353)', () => {
	it('the skill lever: a grunt holds fire on what it sees only through glass; the full kit fires', () => {
		const rules = rulesOf(world);
		const glassy: Alert = { ...createAlert(), state: 'spotted', sees: true, glass: true };
		const open: Alert = { ...createAlert(), state: 'spotted', sees: true };
		const grunt = skilled(rules, 'tactical');
		const officer = skilled(rules, 'officer');
		expect(grunt.glassAim).toBe(false);
		expect(officer.glassAim).toBe(true);
		expect(skilled(rules, 'boss').glassAim).toBe(true);
		expect(aimsAcrossGlass(rules, grunt, glassy)).toBe(false);
		expect(aimsAcrossGlass(rules, officer, glassy)).toBe(true);
		// In the open, or out of sight, glass changes nothing.
		expect(aimsAcrossGlass(rules, grunt, open)).toBe(true);
		expect(aimsAcrossGlass(rules, grunt, { ...glassy, sees: false })).toBe(true);
		// With ?foeglass=off its rounds cannot break glass: nobody fires through it.
		expect(aimsAcrossGlass({ ...rules, foeGlass: false }, officer, glassy)).toBe(false);
	});

	it('an officer sees the machine across the block, breaks both panes, then hits it', () => {
		const target = machine(beyond(42));
		const { shots, broken } = fight(world, 'officer', target, 20000);
		expect(shots.length).toBeGreaterThan(0);
		// It acquired before anything broke: its first rounds struck intact glass.
		expect(shots[0]!.glassOnly).toBe(true);
		expect(broken.size).toBeGreaterThanOrEqual(2);
		const twice = shots.filter((s) => (s.shot.through?.length ?? 0) >= 2);
		expect(twice.length).toBeGreaterThan(0);
		// No free penetration: every round that got past glass went through panes it had broken.
		for (const { shot } of shots)
			for (const p of shot.through ?? []) expect(broken.has(p)).toBe(true);
	});

	it('a grunt sees the same machine and holds its fire while it has it only through glass', () => {
		const target = machine(beyond(42));
		const { shots, lead } = fight(world, 'tactical', target, 6000);
		expect(lead.roam?.alert?.state).toBe('spotted');
		expect(shots.filter((s) => s.glassOnly)).toEqual([]);
	});

	it('behind the pillar the officer stops hitting what it cannot see', () => {
		const { shots } = fight(pillared, 'officer', machine(beyond(42)), 20000);
		expect(shots.filter((s) => s.shot.through?.length === 2)).toEqual([]);
	});
});

describe('a pilot it sees inside, at a window: three responses (#1391, #2353)', () => {
	/** A pilot's soles on storey 2 (floor 8.05 m), 3 m in from the south wall at x = 42. */
	const soles = { x: 42, y: 8.05, z: 53 };
	const pilot: Quarry = { position: soles, afoot: true, forward: null };
	const facing = lookRotation(north);

	it('every one of them sees the pilot, through glass', () => {
		expect(glimpse(world, eye(42), facing, { position: soles, afoot: true })).toBe('glass');
	});

	it('the grunt notices and watches: no fire', () => {
		const { shots, lead } = fight(world, 'tactical', pilot, 6000);
		expect(lead.roam?.alert?.state).not.toBe('unaware');
		expect(shots).toEqual([]);
	});

	it('the boss brings the building down: it may demolish, never aims at the pilot', () => {
		const rules = rulesOf(world);
		expect(demolishes(rules, 'boss')).toBe(true);
		const spotted: Alert = { ...createAlert(), state: 'spotted', at: soles, sees: true };
		expect(firesThroughGlass(rules, 'boss', spotted, pilot)).toBe(false);
	});

	it('the officer aims at the pilot through the window', () => {
		const rules = rulesOf(world);
		expect(demolishes(rules, 'officer')).toBe(false);
		const { shots } = fight(world, 'officer', pilot, 20000);
		expect(shots.length).toBeGreaterThan(0);
		const atPilot = shots.filter(
			(s) =>
				!!s.shot.through?.length &&
				pilotKiller([s.shot], [], soles, DEATH, world.occluders) !== null
		);
		expect(atPilot.length).toBeGreaterThan(0);
	});
});

describe('coming round the building when unable to shoot through glass (#3635)', () => {
	function groundedWalker(
		rules: RoamRules,
		at: { x: number; y: number; z: number },
		extra: Partial<Lead> = {}
	): Lead {
		const position = eye(42);
		const lead = startRoam(
			{
				id: 1,
				travelled: 0,
				position,
				before: position,
				orientation: lookRotation(north),
				moving: true,
				health: createHealth('grunt'),
				role: 'tactical',
				walker: { stand: EYE_Y, grounded: true, stride: 0, hopMs: 60_000 },
				...extra
			},
			rules,
			7
		);
		return {
			...lead,
			roam: {
				...lead.roam!,
				joined: true,
				alert: { ...createAlert(), state: 'spotted', at, sees: true, glass: true }
			}
		};
	}

	function runFor(start: Lead, rules: RoamRules, quarry: Quarry, ms = 10_000) {
		let lead = start;
		let glassShots = 0;
		let openShots = 0;
		const actions = new Set<string>();
		const broken = new Set<string>();
		for (let t = 0; t < ms; t += STEP_MS) {
			const out = stepRoam(lead, { ...rules, broken: new Set(broken) }, quarry, STEP_MS);
			lead = out.lead;
			if (lead.roam?.acted ?? lead.roam?.brain.action)
				actions.add((lead.roam?.acted ?? lead.roam?.brain.action)!);
			const a = lead.roam?.alert;
			const glassOnly = !!a?.sees && !!a.glass;
			for (const s of out.shots) {
				if (s.kind !== 'pulse') continue;
				if (glassOnly) glassShots++;
				else openShots++;
				if (s.pane) broken.add(s.pane);
			}
		}
		return {
			lead,
			actions,
			glassShots,
			openShots,
			moved: Math.hypot(lead.position.x - start.position.x, lead.position.z - start.position.z),
			alongStreet: Math.abs(lead.position.x - start.position.x)
		};
	}

	it('shipped Patient Gen 2: tactical pod spotting a pilot at a window walks along the street instead of freezing', () => {
		const rules = cityRoam(world, CITY_BEHAVIOUR, '')!;
		const pilot: Quarry = { position: { x: 42, y: 8.05, z: 53 }, afoot: true, forward: null };
		const out = runFor(groundedWalker(rules, pilot.position), rules, pilot);
		expect(out.glassShots).toBe(0);
		expect(out.openShots).toBe(0);
		expect(out.moved).toBeGreaterThan(10);
	});

	it('shipped Patient Gen 2: tactical pod spotting a Veritech across glass within 170 m comes round and fires in the open', () => {
		const rules = cityRoam(world, CITY_BEHAVIOUR, '')!;
		const craft = machine(beyond(42));
		const out = runFor(groundedWalker(rules, craft.position), rules, craft);
		expect(out.glassShots).toBe(0);
		expect(out.alongStreet).toBeGreaterThan(10);
		expect(out.openShots).toBeGreaterThan(0);
	});

	it('plain rules (Male Power Armor and ?regultlab=off): tactical walker spotting a Veritech across glass within 170 m comes round', () => {
		const craft = machine(beyond(42));
		const shipped = cityRoam(world, CITY_BEHAVIOUR, '')!;
		const armour = runFor(
			groundedWalker(shipped, craft.position, { look: 'battlesuit' }),
			shipped,
			craft
		);
		expect(armour.glassShots).toBe(0);
		expect(armour.alongStreet).toBeGreaterThan(10);
		expect(armour.openShots).toBeGreaterThan(0);

		const plain = cityRoam(world, CITY_BEHAVIOUR, '?regultlab=off')!;
		const regult = runFor(groundedWalker(plain, craft.position), plain, craft);
		expect(regult.glassShots).toBe(0);
		expect(regult.alongStreet).toBeGreaterThan(10);
		expect(regult.openShots).toBeGreaterThan(0);
	});

	it('with ?foeglass=off a siege walker spotting a Veritech across glass within 170 m comes round instead of freezing', () => {
		const rules = cityRoam(world, CITY_BEHAVIOUR, '?foeglass=off')!;
		const craft = machine(beyond(42));
		const out = runFor(
			groundedWalker(rules, craft.position, { role: 'siege', health: createHealth('siege') }),
			rules,
			craft
		);
		expect(out.glassShots).toBe(0);
		expect(out.alongStreet).toBeGreaterThan(10);
		expect(out.openShots).toBeGreaterThan(0);
	});

	it('badly hurt tactical pod spotting a Veritech across glass still breaks off (wary)', () => {
		const craft = machine(beyond(42));
		for (const search of ['', '?regultlab=off']) {
			const rules = cityRoam(world, CITY_BEHAVIOUR, search)!;
			const base = groundedWalker(rules, craft.position);
			const hurt: Lead = {
				...base,
				health: { ...base.health, left: base.health.max * 0.05 }
			};
			const startGap = Math.hypot(
				hurt.position.x - craft.position.x,
				hurt.position.z - craft.position.z
			);
			const out = runFor(hurt, rules, craft, 4000);
			const endGap = Math.hypot(
				out.lead.position.x - craft.position.x,
				out.lead.position.z - craft.position.z
			);
			expect(out.actions.has('wary')).toBe(true);
			expect(endGap).toBeGreaterThan(startGap + 30);
			expect(out.glassShots).toBe(0);
			expect(out.openShots).toBe(0);
		}
	});
});
