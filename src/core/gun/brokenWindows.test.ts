/**
 * Rounds through broken windows (#2349): a round of the player's gun that
 * goes in through one broken window and out through another flies on, to a
 * foe beyond the building; a wall, a frame, a floor or intact glass still
 * stops it, and intact glass still takes the hit as before.
 */
import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { cityLayout, type Building, type CityLayout, type Part } from '../city/layout';
import type { Pane } from '../city/glass';
import { paneAt, roundEnd } from '../guide/glassRounds';
import { ALERT } from '../guide/alert';
import { gunAim } from '../guardian/view';
import { stepGuardian } from '../guardian/guardian';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { defaultMissionTuning } from '../mission/sequencer';
import { roamRules, roamWorld } from '../guide/roam';
import { createHealth } from '../combat/damage';
import { defaultGuardianTuning } from '../guardian/guardian';
import type { Lead } from '../guide/lead';
import { sub, type Vec3 } from '../math';
import { createRun, gunWindows, stepRun, type Run, type RunRules } from '../run';
import { aimAt, type Aim, type GunWorld } from './gun';

/**
 * guide/glassRounds.test's office block: 30 m square, six storeys of punched
 * windows ('grid'), south wall at z = 50, north wall at z = 80.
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
const panes = world.panes!;

/** Storey 2's glass band, mid-height. */
const Y = 10.5;
const NORTH = { x: 0, y: 0, z: 1 };
const SOUTH = { x: 0, y: 0, z: -1 };

/** The pane on the south (`z` = 50) or north (`z` = 80) wall nearest `x`, on storey 2. */
function paneNear(z: number, x: number): Pane {
	const facing = z === part.z0 ? NORTH : SOUTH;
	const found = panes
		.near({ x, y: Y, z }, 6)
		.map((n) => n.pane)
		.filter((p) => Math.abs(p.z - z) < 1e-3 && Math.abs(p.y - Y) < 1)
		.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
	if (!found) throw new Error(`no pane near x ${x} at z ${z}`);
	expect(paneAt(panes, { x: found.x, y: found.y, z }, facing)?.id).toBe(found.id);
	return found;
}

const windows = (...broken: Pane[]): NonNullable<GunWorld['windows']> => ({
	panes,
	broken: new Set(broken.map((p) => p.id))
});

/** A line from `from` through `via`, and the point `beyond` metres past `via` on it. */
function line(from: Vec3, via: Vec3, beyond: number): { aim: Aim; foe: Vec3 } {
	const d = sub(via, from);
	const n = Math.hypot(d.x, d.y, d.z);
	const direction = { x: d.x / n, y: d.y / n, z: d.z / n };
	const foe = {
		x: via.x + direction.x * beyond,
		y: via.y + direction.y * beyond,
		z: via.z + direction.z * beyond
	};
	return { aim: { origin: from, direction }, foe };
}

describe('the gun through broken windows (#2349)', () => {
	const south = paneNear(part.z0, 42);
	const north = paneNear(part.z1, south.x);
	/** Out on the street south of the block, level with storey 2's glass. */
	const from = { x: south.x, y: Y, z: 10 };
	const straight = line(from, { x: north.x, y: Y, z: part.z1 }, 40);

	it('through two broken windows on opposite sides, it hits the foe beyond', () => {
		const shot = aimAt(straight.aim, {
			occluders: world.occluders,
			target: straight.foe,
			windows: windows(south, north)
		});
		expect(shot.lands).toBe('target');
		expect(shot.to.z).toBeGreaterThan(part.z1 + 30);
	});

	it('with no foe there, it flies on past the building', () => {
		const shot = aimAt(straight.aim, {
			occluders: world.occluders,
			target: null,
			windows: windows(south, north)
		});
		expect(shot.lands).toBe('none');
		expect(shot.to.z).toBeGreaterThan(part.z1 + 500);
	});

	it('the far window intact: it stops on that pane, as a hit on glass always has', () => {
		const shot = aimAt(straight.aim, {
			occluders: world.occluders,
			target: straight.foe,
			windows: windows(south)
		});
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(part.z1, 3);
		// Struck from inside: the gun names it, for the run to break.
		expect(shot.pane).toBe(north.id);
	});

	it('the near window intact: it stops on the near pane', () => {
		const shot = aimAt(straight.aim, {
			occluders: world.occluders,
			target: straight.foe,
			windows: windows(north)
		});
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(part.z0, 3);
		expect(shot.pane).toBe(south.id);
	});

	it('without the windows (space, ?foeglass=off), the building is solid as before', () => {
		const shot = aimAt(straight.aim, { occluders: world.occluders, target: straight.foe });
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(part.z0, 3);
	});

	it('at an angle, through two offset broken windows, it hits the foe beyond', () => {
		// Two bays along on the far side: a slanted line through both openings' middles.
		const far = paneNear(part.z1, south.x + 9);
		expect(far.x - south.x).toBeGreaterThan(6);
		const d = { x: far.x - south.x, z: part.z1 - part.z0 };
		const k = 40 / d.z;
		const start = { x: south.x - d.x * k, y: Y, z: part.z0 - 40 };
		const slant = line(start, { x: far.x, y: Y, z: part.z1 }, 40);
		const shot = aimAt(slant.aim, {
			occluders: world.occluders,
			target: slant.foe,
			windows: windows(south, far)
		});
		expect(shot.lands).toBe('target');
		// The straight-across pane broken instead: the slanted line meets the far wall elsewhere.
		const wrong = aimAt(slant.aim, {
			occluders: world.occluders,
			target: slant.foe,
			windows: windows(south, north)
		});
		expect(wrong.lands).toBe('world');
		expect(wrong.to.z).toBeCloseTo(part.z1, 3);
	});

	it('a solid wall between the far openings stops it, both windows broken', () => {
		// In through the broken south pane, onto the north wall's pier beside the broken north pane.
		const pier = { x: north.x + north.width / 2 + 0.6, y: Y, z: part.z1 };
		expect(paneAt(panes, pier, NORTH)).toBeNull();
		const d = { x: pier.x - south.x, z: part.z1 - part.z0 };
		const start = { x: south.x - (d.x * 40) / d.z, y: Y, z: part.z0 - 40 };
		const onPier = line(start, pier, 40);
		const shot = aimAt(onPier.aim, {
			occluders: world.occluders,
			target: onPier.foe,
			windows: windows(south, north)
		});
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(part.z1, 3);
	});

	it("a window's frame stops it: a line onto the wall beside a broken pane", () => {
		const frame = { x: south.x + south.width / 2 + 0.3, y: Y, z: part.z0 };
		expect(paneAt(panes, frame, NORTH)).toBeNull();
		const onFrame = line({ x: frame.x, y: Y, z: 10 }, frame, 80);
		const shot = aimAt(onFrame.aim, {
			occluders: world.occluders,
			target: onFrame.foe,
			windows: windows(south, north)
		});
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(part.z0, 3);
	});

	it('the far wall under the glass stops it: in on storey 2, down onto the solid sill', () => {
		const low = line(from, { x: north.x, y: 2, z: part.z1 }, 40);
		const shot = aimAt(low.aim, {
			occluders: world.occluders,
			target: low.foe,
			windows: windows(south, north)
		});
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeLessThan(part.z1 + 1e-3);
	});

	it("checked from the pod's muzzle too (#2108): a muzzle whose own line meets the wall is stopped", () => {
		const shot = aimAt(
			{ ...straight.aim, muzzle: { x: south.x + south.width / 2 + 1, y: Y, z: 10 } },
			{ occluders: world.occluders, target: straight.foe, windows: windows(south, north) }
		);
		expect(shot.lands).toBe('world');
		// ...and a muzzle beside the eye with the same clear line still hits.
		const clear = aimAt(
			{ ...straight.aim, muzzle: { x: from.x, y: Y - 0.3, z: 11 } },
			{ occluders: world.occluders, target: straight.foe, windows: windows(south, north) }
		);
		expect(clear.lands).toBe('target');
	});
});

describe('the run hands the gun its broken windows (#2349)', () => {
	const roam = { foeGlass: true, world } as unknown as NonNullable<RunRules['roam']>;
	const base = { roam } as unknown as RunRules;
	const run = (broken?: string[]) => ({ ...(broken ? { broken } : {}) }) as unknown as Run;

	it('none broken: no windows, the plain ray', () => {
		expect(gunWindows(run(), base)).toBeNull();
		expect(gunWindows(run([]), base)).toBeNull();
	});

	it('some broken: the city panes and those ids', () => {
		const w = gunWindows(run(['a', 'b']), base)!;
		expect(w.panes).toBe(panes);
		expect([...w.broken]).toEqual(['a', 'b']);
	});

	it('?foeglass=off (sim): no windows', () => {
		const off = { roam: { ...roam, foeGlass: false } } as unknown as RunRules;
		expect(gunWindows(run(['a']), off)).toBeNull();
	});
});

describe('stepRun: a round through broken windows wears down a foe beyond (#2349)', () => {
	/** The same block, curtain-walled: glass floor to ceiling between thin mullions. */
	const curtainLayout: CityLayout = {
		...layout,
		buildings: [{ ...block, parts: [{ ...part, facade: 'curtain' }] }]
	};
	const curtain = roamWorld(curtainLayout, proxies);
	const glass = curtain.panes!;
	const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
	const pass: Graze = (_, after) => ({ state: after, contact: null });
	const plain = {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: pass, open: pass },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		occluders: curtain.occluders,
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim,
			fighterAim: null
		}
	} satisfies RunRules;
	const rules: RunRules = { ...plain, roam: roamRules(curtain, undefined, null, ALERT) };
	const idle = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		fire: () => false
	};
	const firing = { ...idle, fire: () => true };

	/** Landed in Guardian, then moved onto the street south of the block, its gun line north through storey 2. */
	function standing(): Run {
		let run = createRun(plain, 'deck');
		for (let k = 0; k < 240; k++)
			run = stepRun(run, { ...idle, transform: () => k === 0 }, plain).run;
		expect(run.mode?.form).toBe('guardian');
		const eye = gunAim(run.craft, run.mode!.stand).origin;
		const p = run.craft.position;
		// Clear of the mullions (every 2 m) and floors (every 4 m) for both the eye's line and the muzzle's.
		const to = { x: 45.5 - eye.x, y: 17 - eye.y, z: 10 - eye.z };
		const moved = {
			...run,
			craft: { ...run.craft, position: { x: p.x + to.x, y: p.y + to.y, z: p.z + to.z } }
		};
		// One step to settle where it stands, so its line is the one it fires on.
		return stepRun(moved, idle, plain).run;
	}

	/** The panes a line from `from` to `to` meets, in order, broken one by one until it gets through. */
	function openings(from: Vec3, to: Vec3, broken: Set<string>): string[] {
		const met: string[] = [];
		for (let k = 0; k < 6; k++) {
			const end = roundEnd(curtain.occluders, from, to, 'playerRound', { panes: glass, broken });
			if (end.reached) return met;
			if (!end.hit) throw new Error(`stopped on a wall at ${JSON.stringify(end.point)}`);
			broken.add(end.hit);
			met.push(end.hit);
		}
		throw new Error('never got through');
	}

	it("through both walls' broken glass the foe beyond takes the rounds; the far glass whole, it takes none", () => {
		const run = standing();
		const line = gunAim(run.craft, run.mode!.stand);
		expect(line.direction.z).toBeGreaterThan(0.999);
		const at = { x: line.origin.x, y: line.origin.y, z: part.z1 + 40 };
		const foe: Lead = {
			travelled: 0,
			position: at,
			before: at,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: false,
			health: createHealth('leader')
		};
		// The panes the eye's line and the pod's muzzle's line (#2108) meet on the way to the foe.
		const broken = new Set<string>();
		const all = [
			...openings(line.origin, at, broken),
			...openings(line.muzzle ?? line.origin, at, broken)
		];
		const near = all.filter((id) => !isNorth(id));
		const far = all.filter(isNorth);
		expect(near.length).toBeGreaterThan(0);
		expect(far.length).toBeGreaterThan(0);
		const fight = (list: string[]) => {
			let r: Run = { ...run, lead: foe, broken: list };
			for (let n = 0; n < 30; n++) {
				const st = stepRun(r, firing, rules);
				r = st.run;
			}
			return r;
		};
		const through = fight(all);
		expect(through.lead!.health.left).toBeLessThan(foe.health.left);
		const whole = fight(near);
		expect(whole.lead!.health.left).toBe(foe.health.left);
		// The far glass took the rounds, from inside: broken from then on, as glass always has been.
		expect(whole.broken!.some(isNorth)).toBe(true);
		// ...and with `?foeglass=off` (sim) the block is solid, as before.
		const solid = { ...rules, roam: { ...rules.roam!, foeGlass: false } };
		let off: Run = { ...run, lead: foe, broken: all };
		for (let n = 0; n < 30; n++) off = stepRun(off, firing, solid).run;
		expect(off.lead!.health.left).toBe(foe.health.left);
	});

	/** A pane id is `building.part.wall.…`: which of the block's walls is the north one, by a pane on it. */
	function isNorth(id: string): boolean {
		const pane = glass
			.near({ x: 55, y: 10.5, z: part.z1 }, 2)
			.find((n) => Math.abs(n.pane.z - part.z1) < 1e-3)!.pane;
		return id.split('.')[2] === pane.id.split('.')[2];
	}
});
