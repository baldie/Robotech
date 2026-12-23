/**
 * Regression tests for #2108: player must not shoot through building corners
 * in Battloid or Guardian mode — whether the over-the-shoulder camera sees
 * past the corner while the gun muzzle is behind it, the reticle sits on the
 * corner edge within a foe's hit sphere, or the unclipped camera seat sits
 * inside a building box.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createHealth } from '../combat/damage';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning, type FlightState } from '../flight/model';
import {
	defaultBattloidTuning,
	defaultGuardianTuning,
	level,
	stepGuardian
} from '../guardian/guardian';
import { BATTLOID_MUZZLE, GUARDIAN_MUZZLE, gunAim, walkerMuzzle } from '../guardian/view';
import type { Lead } from '../guide/lead';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import type { Vec3 } from '../math';
import { boxOccluders } from '../world/occlusion';
import { aimAt, fighterAim, type Shot } from './gun';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

const poseAt = (x: number, y: number, z: number, yaw = 0): FlightState => ({
	position: { x, y, z },
	orientation: level(yaw),
	speed: 0
});

const foeAt = (position: Vec3): Lead => ({
	travelled: 0,
	position,
	before: position,
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	moving: false,
	health: createHealth('leader')
});

function makeRules(walls: readonly ReturnType<typeof box>[]): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		occluders: boxOccluders([street, ...walls]),
		guardian: {
			tuning: { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } },
			ground: [street, ...walls],
			step: stepGuardian,
			aim: gunAim
		}
	};
}

function walkerRun(
	r: RunRules,
	form: 'guardian' | 'battloid',
	craft: FlightState,
	lead: Lead | null
): Run {
	const base = createRun(r, 'deck');
	const stand = form === 'battloid' ? 1 : 0;
	return {
		...base,
		craft,
		craftBefore: craft,
		mode: {
			...base.mode!,
			form,
			progress: 1,
			stand,
			grounded: true
		},
		lead
	};
}

function fireSteps(
	run: Run,
	r: RunRules,
	n: number,
	aimPoint: { x: number; y: number } | null = null
) {
	const shots: Shot[] = [];
	const events: string[] = [];
	const input: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		fire: () => true,
		...(aimPoint ? { aim: () => ({ point: aimPoint, limits: { x: 1, y: 1 } }) } : {})
	};
	for (let i = 0; i < n; i++) {
		const step = stepRun(run, input, r);
		run = step.run;
		shots.push(...(step.gun?.shots ?? []));
		events.push(...(step.gun?.events ?? []).map(String));
	}
	return { run, shots, events };
}

describe('walkerMuzzle matches the Guardian and Battloid gun pod offsets (#2108)', () => {
	it('places the muzzle in the craft’s heading frame for Guardian and Battloid', () => {
		const east = poseAt(100, 11.37, 50, Math.PI / 2);
		const gm = walkerMuzzle(east, 0);
		expect(gm.x).toBeCloseTo(100 + GUARDIAN_MUZZLE.ahead, 6);
		expect(gm.y).toBeCloseTo(11.37 + GUARDIAN_MUZZLE.up, 6);
		expect(gm.z).toBeCloseTo(50 - GUARDIAN_MUZZLE.right, 6);
		const bm = walkerMuzzle(east, 1);
		expect(bm.x).toBeCloseTo(100 + BATTLOID_MUZZLE.ahead, 6);
		expect(bm.y).toBeCloseTo(11.37 + BATTLOID_MUZZLE.up, 6);
		expect(bm.z).toBeCloseTo(50 - BATTLOID_MUZZLE.right, 6);
	});
});

describe('Battloid cannot shoot through building corners (#2108)', () => {
	// Building corner on the left: x in [-30, 4.5], y in [0, 60], z in [20, 60].
	// Battloid at x=0, z=0 facing +z:
	//   - over-the-shoulder eye is at x=+5.5, z=-19 (clear past the x=4.5 corner)
	//   - gun muzzle is at x≈+3.3, z≈+8.5 (still behind the x=4.5 corner)
	const corner = box({ x: -12.75, y: 30, z: 40 }, { x: 17.25, y: 30, z: 20 });
	const occluders = boxOccluders([street, corner]);

	it('blocks rounds aimed past the corner when the gun muzzle is still behind the wall', () => {
		const craft = poseAt(0, defaultBattloidTuning.footHeight, 0);
		const aim = gunAim(craft, 1);
		const target = { x: aim.origin.x, y: aim.origin.y, z: 120 };
		const shot = aimAt(aim, { occluders, target });
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(20, 1);
		expect(shot.to.x).toBeLessThanOrEqual(4.5 + 1e-3);
	});

	it('blocks open-street rounds (no foe) from passing through the corner', () => {
		const craft = poseAt(0, defaultBattloidTuning.footHeight, 0);
		const aim = gunAim(craft, 1);
		const shot = aimAt(aim, { occluders, target: null });
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(20, 1);
	});

	it('does not damage a foe down the street from behind the corner in stepRun', () => {
		const r = makeRules([corner]);
		const craft = poseAt(0, defaultBattloidTuning.footHeight, 0);
		const eye = gunAim(craft, 1).origin;
		const foe = foeAt({ x: eye.x, y: eye.y, z: 120 });
		const out = fireSteps(walkerRun(r, 'battloid', craft, foe), r, 45);
		expect(out.shots.length).toBeGreaterThan(10);
		for (const s of out.shots) {
			expect(s.lands).toBe('world');
			expect(s.to.z).toBeCloseTo(20, 1);
		}
		expect(out.events).toEqual([]);
		expect(out.run.lead?.health.left).toBe(foe.health.left);
	});

	it('hits cleanly once the Battloid steps out past the corner', () => {
		const r = makeRules([corner]);
		// Stepped right to x=2.5: muzzle is at x≈5.8 > 4.5, clear of the corner.
		const craft = poseAt(2.5, defaultBattloidTuning.footHeight, 0);
		const eye = gunAim(craft, 1).origin;
		const foe = foeAt({ x: eye.x, y: eye.y, z: 120 });
		const out = fireSteps(walkerRun(r, 'battloid', craft, foe), r, 45);
		expect(out.shots.every((s) => s.lands === 'target')).toBe(true);
		expect(out.events.length).toBeGreaterThan(0);
		expect(out.run.lead!.health.left).toBeLessThan(foe.health.left);
	});

	it('stops on the wall face when standing close enough for the gun barrel to poke into the building', () => {
		// Corner at x in [-30, 4.5], z in [7.5, 47.5]:
		//   - pivot at (0, 11.37, 0) is 7.5 m outside the wall (legal under grazeRadius=7)
		//   - eye at x=+5.5 sees past the x=4.5 corner to the foe at z=100
		//   - Battloid muzzle at (3.3, 10.07, 8.5) pokes 1 m INSIDE the building box!
		// A muzzle->target ray alone would skip the box via holds(box, muzzle); pivot->muzzle catches it.
		const closeCorner = box({ x: -12.75, y: 30, z: 27.5 }, { x: 17.25, y: 30, z: 20 });
		const closeOcc = boxOccluders([street, closeCorner]);
		const craft = poseAt(0, defaultBattloidTuning.footHeight, 0);
		const aim = gunAim(craft, 1);
		const shot = aimAt(aim, {
			occluders: closeOcc,
			target: { x: aim.origin.x, y: aim.origin.y, z: 100 }
		});
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(7.5, 1);
	});
});

describe('Guardian cannot shoot through building corners (#2108)', () => {
	it('blocks rounds past a right-side corner when Guardian’s right-hand gun pod is still behind the wall', () => {
		// Guardian seat is centered (side: 0), while its gun pod rides right (~1.9 m).
		// Wall on the right: x in [1.0, 30], z in [20, 60].
		// Camera at x=0 sees straight past x=1.0, but gun muzzle at x≈1.9 is behind the wall.
		const rightCorner = box({ x: 15.5, y: 30, z: 40 }, { x: 14.5, y: 30, z: 20 });
		const r = makeRules([rightCorner]);
		const craft = poseAt(0, defaultGuardianTuning.footHeight, 0);
		const eye = gunAim(craft, 0).origin;
		const foe = foeAt({ x: eye.x, y: eye.y, z: 120 });
		const out = fireSteps(walkerRun(r, 'guardian', craft, foe), r, 45);
		expect(out.shots.length).toBeGreaterThan(10);
		for (const s of out.shots) {
			expect(s.lands).toBe('world');
			expect(s.to.z).toBeCloseTo(20, 1);
		}
		expect(out.events).toEqual([]);
		expect(out.run.lead?.health.left).toBe(foe.health.left);
	});

	it('hits cleanly once Guardian steps clear of the right-side corner', () => {
		const rightCorner = box({ x: 15.5, y: 30, z: 40 }, { x: 14.5, y: 30, z: 20 });
		const r = makeRules([rightCorner]);
		// Stepped left to x=-2.5: muzzle is at x≈-0.6 < 1.0, clear of the corner.
		const craft = poseAt(-2.5, defaultGuardianTuning.footHeight, 0);
		const eye = gunAim(craft, 0).origin;
		const foe = foeAt({ x: eye.x, y: eye.y, z: 120 });
		const out = fireSteps(walkerRun(r, 'guardian', craft, foe), r, 45);
		expect(out.shots.every((s) => s.lands === 'target')).toBe(true);
		expect(out.events.length).toBeGreaterThan(0);
	});

	it('blocks rounds over a low wall when the elevated camera sees over it but Guardian’s gun pod is below it', () => {
		// Low wall 10 m tall across the street: camera eye is at y=12.97 (sees over),
		// Guardian's gun muzzle is at y≈5.67 (below the wall top).
		const lowWall = box({ x: 0, y: 5, z: 25 }, { x: 30, y: 5, z: 5 });
		const r = makeRules([lowWall]);
		const craft = poseAt(0, defaultGuardianTuning.footHeight, 0);
		const eye = gunAim(craft, 0).origin;
		const foe = foeAt({ x: eye.x, y: eye.y, z: 120 });
		const out = fireSteps(walkerRun(r, 'guardian', craft, foe), r, 45);
		expect(out.shots.length).toBeGreaterThan(10);
		for (const s of out.shots) {
			expect(s.lands).toBe('world');
			expect(s.to.z).toBeCloseTo(20, 1);
		}
		expect(out.events).toEqual([]);
	});

	it('blocks rounds aimed past a left corner with the mouse when Guardian’s gun pod is still behind the wall', () => {
		// Wall on the left: x in [-30, 0], z in [20, 60].
		// Guardian at x=-4.5 facing +z: muzzle is at x≈-2.6 (behind the wall), eye at x=-4.5, z=-22.
		// Aiming right with the mouse looks past x=0 at z=20 (x≈+1.4) while muzzle -> aimPoint clips x≈-0.5 at z=20.
		const leftCorner = box({ x: -15, y: 30, z: 40 }, { x: 15, y: 30, z: 20 });
		const occluders = boxOccluders([street, leftCorner]);
		const craft = poseAt(-4.5, defaultGuardianTuning.footHeight, 0);
		// Mouse aimed slightly right so the camera ray passes x=+1.5 at z=20, clear of the wall.
		const aim = gunAim(craft, 0, { x: 0.14, y: 0.08 });
		const target = {
			x: aim.origin.x + aim.direction.x * 120,
			y: aim.origin.y + aim.direction.y * 120,
			z: aim.origin.z + aim.direction.z * 120
		};
		const shot = aimAt(aim, { occluders, target });
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(20, 1);
	});
});

describe('aiming right on a building corner edge does not bend around onto a foe (#2108)', () => {
	// Wall corner at x in [-30, 1], z in [20, 50].
	// Shooter aims straight along x=0 into the wall face at z=20.
	// Foe sits in the open at x=+6, z=100 — inside the 7 m hit sphere of the aim ray,
	// and clear of the building along the redirected ray from origin (0,10,0) to (6,10,100).
	const corner = box({ x: -14.5, y: 30, z: 35 }, { x: 15.5, y: 30, z: 15 });
	const occluders = boxOccluders([street, corner]);

	it('hits the corner wall instead of snapping to the foe’s 7 m hit sphere', () => {
		const aim = { origin: { x: 0, y: 10, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
		const shot = aimAt(aim, { occluders, target: { x: 6, y: 10, z: 100 } });
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(20, 3);
	});

	it('also blocks a foe hiding within targetRadius (4 m) behind a wall', () => {
		const wall = box({ x: 0, y: 30, z: 100 }, { x: 30, y: 30, z: 2 });
		const aim = { origin: { x: 0, y: 10, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
		// Wall near face is at z=98; foe center is 4 m behind it at z=102.
		const shot = aimAt(aim, {
			occluders: boxOccluders([street, wall]),
			target: { x: 0, y: 10, z: 102 }
		});
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(98, 3);
	});

	it('still hits a foe standing directly in front of a wall (no false block)', () => {
		const backdrop = box({ x: 0, y: 30, z: 110 }, { x: 30, y: 30, z: 2 });
		const aim = { origin: { x: 0, y: 10, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
		// Foe center at z=100, wall behind foe at z=108.
		const shot = aimAt(aim, {
			occluders: boxOccluders([street, backdrop]),
			target: { x: 4, y: 10, z: 100 }
		});
		expect(shot.lands).toBe('target');
	});
});

describe('unclipped camera eye inside a building box cannot skip that building (#2108)', () => {
	// Building on the right: x in [2, 30], y in [0, 60], z in [-25, 30].
	const rightWall = box({ x: 16, y: 30, z: 2.5 }, { x: 14, y: 30, z: 27.5 });
	const occluders = boxOccluders([street, rightWall]);

	it('Battloid with unclipped seat eye inside a building cannot shoot through that building', () => {
		// Pivot at (-5.5, 11.37, 0) — 7.5 m outside the building at x=2 — facing 20° left of +z.
		// Unclipped BATTLOID_SEAT eye lands at x≈+6.2, z≈-16, deep inside rightWall!
		const yaw = (-20 * Math.PI) / 180;
		const craft = poseAt(-5.5, defaultBattloidTuning.footHeight, 0, yaw);
		// Aim right with the mouse straight into/through rightWall toward a foe behind it.
		const aim = gunAim(craft, 1, { x: 0.55, y: 0 });
		expect(aim.origin.x).toBeGreaterThan(2); // confirm unclipped eye is indeed inside rightWall
		const target = {
			x: aim.origin.x + aim.direction.x * 80,
			y: aim.origin.y + aim.direction.y * 80,
			z: aim.origin.z + aim.direction.z * 80
		};
		const shot = aimAt(aim, { occluders, target });
		expect(shot.lands).toBe('world');
		expect(shot.to.x).toBeLessThanOrEqual(2 + 1e-3);
	});

	it('Guardian with unclipped seat eye inside a building behind it cannot shoot through that building', () => {
		// Building at x in [2, 30], z in [-25, 30].
		// Guardian pivot at (-5.5, 6.47, 0) facing 30° left of +z:
		// Unclipped STREET_SEAT eye (back: 22) lands at x≈+5.5, z≈-19, inside rightWall!
		const yaw = (-30 * Math.PI) / 180;
		const craft = poseAt(-5.5, defaultGuardianTuning.footHeight, 0, yaw);
		const aim = gunAim(craft, 0, { x: 0.65, y: 0 });
		expect(aim.origin.x).toBeGreaterThan(2); // confirm unclipped eye is inside rightWall
		const target = {
			x: aim.origin.x + aim.direction.x * 80,
			y: aim.origin.y + aim.direction.y * 80,
			z: aim.origin.z + aim.direction.z * 80
		};
		const shot = aimAt(aim, { occluders, target });
		expect(shot.lands).toBe('world');
		expect(shot.to.x).toBeLessThanOrEqual(2 + 1e-3);
	});

	it('does not hit a foe on the far side of that building in stepRun either', () => {
		const r = makeRules([rightWall]);
		const yaw = (-20 * Math.PI) / 180;
		const craft = poseAt(-5.5, defaultBattloidTuning.footHeight, 0, yaw);
		const aim = gunAim(craft, 1, { x: 0.55, y: 0 });
		const foe = foeAt({
			x: aim.origin.x + aim.direction.x * 80,
			y: aim.origin.y + aim.direction.y * 80,
			z: aim.origin.z + aim.direction.z * 80
		});
		const out = fireSteps(walkerRun(r, 'battloid', craft, foe), r, 45, { x: 0.55, y: 0 });
		expect(out.shots.length).toBeGreaterThan(10);
		expect(out.shots.every((s) => s.lands === 'world')).toBe(true);
		expect(out.events).toEqual([]);
		expect(out.run.lead?.health.left).toBe(foe.health.left);
	});

	it('still fires cleanly down the open street when backed near a building behind the mech', () => {
		// Building strictly behind the mech (z in [-30, -10]), so unclipped eye (z=-19) is inside it,
		// while the street ahead (+z) is completely clear.
		const behind = box({ x: 0, y: 30, z: -20 }, { x: 30, y: 30, z: 10 });
		const r = makeRules([behind]);
		const craft = poseAt(0, defaultBattloidTuning.footHeight, 0);
		const foe = foeAt({ x: 2.5, y: defaultBattloidTuning.footHeight + 1.5, z: 100 });
		const out = fireSteps(walkerRun(r, 'battloid', craft, foe), r, 45);
		expect(out.shots.length).toBeGreaterThan(10);
		expect(out.shots.every((s) => s.lands === 'target')).toBe(true);
		expect(out.events.length).toBeGreaterThan(0);
	});
});

describe('a foe half behind a corner does not shield one in the open on the line (#2720)', () => {
	// Foe A is 150 m out, 4 m off the gun's line (inside its hit sphere), its centre
	// behind a wall whose edge clears the line by 1 m. Foe B is 300 m out, on the line.
	// The wall stands on the side away from the gun's muzzle, so the muzzle sees past it.
	const forms = [
		{ form: 'guardian', stand: 0, side: -1, foot: defaultGuardianTuning.footHeight },
		{ form: 'battloid', stand: 1, side: 1, foot: defaultBattloidTuning.footHeight },
		{ form: 'fighter', stand: 0, side: -1, foot: 40 }
	] as const;

	const setUp = ({ form, stand, side, foot }: (typeof forms)[number]) => {
		const craft = poseAt(0, foot, 0);
		const aim = form === 'fighter' ? fighterAim(craft) : gunAim(craft, stand);
		const on = (d: number, off = 0): Vec3 => ({
			x: aim.origin.x + aim.direction.x * d + off,
			y: aim.origin.y + aim.direction.y * d,
			z: aim.origin.z + aim.direction.z * d
		});
		const wall = box({ x: aim.origin.x + side * 21, y: 50, z: on(100).z }, { x: 20, y: 50, z: 20 });
		const base = makeRules([wall]);
		const r: RunRules = { ...base, guardian: { ...base.guardian!, fighterAim } };
		const a = foeAt(on(150, side * 4));
		const b = foeAt(on(300));
		const start = (lead: Lead, escorts: readonly Lead[]): Run => {
			const run = walkerRun(r, form === 'fighter' ? 'guardian' : form, craft, lead);
			return {
				...run,
				...(form === 'fighter' ? { mode: { ...run.mode!, form, progress: 0 } } : {}),
				waves: { index: 0, phase: 'fighting', phaseMs: 0, escorts }
			};
		};
		return { r, a, b, start };
	};

	for (const f of forms) {
		for (const lead of ['A', 'B'] as const) {
			it(`${f.form}, ${lead} the lead: every round lands on B, none on A`, () => {
				const { r, a, b, start } = setUp(f);
				const run = lead === 'A' ? start(a, [b]) : start(b, [a]);
				const out = fireSteps(run, r, 60);
				expect(out.shots).toHaveLength(20);
				expect(out.shots.map((s) => s.lands)).toEqual(out.shots.map(() => 'target'));
				const [hidden, open] =
					lead === 'A'
						? [out.run.lead!, out.run.waves!.escorts[0]!]
						: [out.run.waves!.escorts[0]!, out.run.lead!];
				expect(hidden.health.left).toBe(a.health.left);
				expect(open.health.left).toBeLessThan(b.health.left);
			});
		}

		it(`${f.form}: A alone behind the corner is still refused (#2108)`, () => {
			const { r, a, start } = setUp(f);
			const out = fireSteps(start(a, []), r, 60);
			expect(out.shots).toHaveLength(20);
			expect(out.shots.some((s) => s.lands === 'target')).toBe(false);
			expect(out.run.lead!.health.left).toBe(a.health.left);
		});

		it(`${f.form}: with A out from behind the corner, the nearer foe takes the rounds`, () => {
			const { r, a, b, start } = setUp(f);
			const open: RunRules = { ...r, occluders: boxOccluders([street]) };
			const out = fireSteps(start(b, [a]), open, 60);
			expect(out.run.waves!.escorts[0]!.health.left).toBeLessThan(a.health.left);
			expect(out.run.lead!.health.left).toBe(b.health.left);
		});
	}
});
