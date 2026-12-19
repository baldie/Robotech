import { describe, expect, it } from 'vitest';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { cityWorld } from '../world/city';
import { cityLayout } from '../city/layout';
import { wallTopAt } from '../city/stairFrame';
import { cityLayout as shippedCity } from '../city/simCity';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import type { Quat, Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import {
	ALERT,
	alertEnabled,
	clearLine,
	createAlert,
	heard,
	noises,
	sees,
	shotFrom,
	stepAlert,
	type Alert,
	type AlertTuning,
	type Racket,
	type Seen
} from './alert';
import { cityRoam } from './cityRoam';
import type { Lead } from './lead';
import { roamRules, roamWorld, sheltered, startRoam, stepRoam, type Quarry } from './roam';
import { skilled } from './skill';

const layout = cityLayout(7);
const world = roamWorld(layout, cityWorld(layout));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;

const quiet: Racket = {
	position: { x: 0, y: 0, z: 0 },
	afoot: true,
	legs: false,
	boost: false,
	stride: false,
	landed: null,
	footLanded: null,
	rounds: [],
	launched: 0,
	bursts: []
};

describe('the noise the player makes (#449)', () => {
	it('on foot, walking, makes none; a hard landing a little', () => {
		expect(noises(quiet)).toEqual([]);
		expect(noises({ ...quiet, footLanded: 3 })).toEqual([]);
		expect(noises({ ...quiet, footLanded: 9 })[0]!.reach).toBe(ALERT.hear.footLanding);
	});

	it('the machine is loud, and the afterburner loudest of its own sounds', () => {
		const machine = { ...quiet, afoot: false };
		const stand = noises({ ...machine, legs: true })[0]!.reach;
		const fly = noises(machine)[0]!.reach;
		const boost = noises({ ...machine, boost: true })[0]!.reach;
		expect(stand).toBeGreaterThan(ALERT.hear.footLanding);
		expect(fly).toBeGreaterThan(stand);
		expect(boost).toBeGreaterThan(fly);
	});

	it('gunfire carries, and so does what it breaks where it lands', () => {
		const at = { x: 300, y: 10, z: 0 };
		const all = noises({ ...quiet, afoot: false, legs: true, rounds: [at] });
		expect(all[0]!.reach).toBe(ALERT.hear.gun);
		expect(all[1]).toEqual({ at, reach: ALERT.hear.impact, fire: true });
	});

	it('a driven car (#810): louder than feet, louder as it goes, quieter than the machine', () => {
		const idle = noises({ ...quiet, car: { speed: 0, runs: true } })[0]!.reach;
		const flat = noises({ ...quiet, car: { speed: 20, runs: true } })[0]!.reach;
		expect(idle).toBeGreaterThan(ALERT.hear.footLanding);
		expect(flat).toBeGreaterThan(idle);
		expect(flat).toBeLessThan(noises({ ...quiet, afoot: false })[0]!.reach);
		// A dead car makes nothing, unless it hits something hard.
		expect(noises({ ...quiet, car: { speed: 3, runs: false } })).toEqual([]);
		const crash = noises({ ...quiet, car: { speed: 3, runs: false, bump: 10 } });
		expect(crash[0]!.reach).toBe(ALERT.hear.carCrash);
	});

	it('missiles: the launch at the machine, each burst where it bursts', () => {
		const burst = { x: 0, y: 0, z: 900 };
		const all = noises({ ...quiet, afoot: false, launched: 2, bursts: [burst] });
		expect(all[0]!.reach).toBe(ALERT.hear.missile);
		expect(all).toContainEqual({ at: burst, reach: ALERT.hear.burst, fire: true });
	});

	it('it hears the nearest noise whose earshot reaches it', () => {
		const ear = { x: 0, y: 0, z: 0 };
		expect(heard(ear, [{ at: { x: 100, y: 0, z: 0 }, reach: 50 }])).toBeNull();
		const near = { at: { x: 40, y: 0, z: 0 }, reach: 50 };
		const loud = { at: { x: 400, y: 0, z: 0 }, reach: 900 };
		expect(heard(ear, [loud, near])).toBe(near);
		expect(heard(ear, undefined)).toBeNull();
	});

	it('is on by default (#545); ?hear=off is the kill switch', () => {
		expect(alertEnabled('')).toBe(true);
		expect(alertEnabled('?hear=on')).toBe(true);
		expect(alertEnabled('?hear=off')).toBe(false);
		expect(alertEnabled('?hear=0')).toBe(false);
	});
});

/** Facing from `eye` toward `at`, level. */
const facing = (eye: Vec3, at: Vec3): Quat => {
	const d = { x: at.x - eye.x, y: 0, z: at.z - eye.z };
	const l = Math.hypot(d.x, d.z);
	return lookRotation({ x: d.x / l, y: 0, z: d.z / l });
};

/** A point in the open on the boulevard, and one up the street. */
const street = { x: 0, y: 0, z: boulevard };
const eyeUp = { x: -150, y: 50, z: boulevard };

describe('what it sees', () => {
	it('a pilot in the open, in front of it, in range', () => {
		const pilot: Seen = { position: street, afoot: true };
		expect(sheltered(world, street)).toBe(false);
		expect(sees(world, eyeUp, facing(eyeUp, street), pilot)).toBe(true);
	});

	it('not behind it, unless right by it', () => {
		const pilot: Seen = { position: street, afoot: true };
		const away = facing(eyeUp, { x: -400, y: 50, z: boulevard });
		expect(sees(world, eyeUp, away, pilot)).toBe(false);
		const close = { x: -20, y: 30, z: boulevard };
		expect(sees(world, close, facing(close, { x: -400, y: 30, z: boulevard }), pilot)).toBe(true);
	});

	it('a pilot on foot not past its sight; the machine much further', () => {
		const eye = { x: -ALERT.sight.foot - 40, y: 50, z: boulevard };
		const look = facing(eye, street);
		expect(sees(world, eye, look, { position: street, afoot: true })).toBe(false);
		expect(sees(world, eye, look, { position: { ...street, y: 30 }, afoot: false })).toBe(true);
	});

	it('not through a building', () => {
		const b = world.buildings.find((x) => x.top > 60)!;
		const { lot } = b;
		const cz = (lot.z0 + lot.z1) / 2;
		const from = { x: lot.x0 - 40, y: 10, z: cz };
		const to = { x: lot.x1 + 40, y: 10, z: cz };
		expect(clearLine(world, from, to)).toBe(false);
		// Over its roof, it is in the clear.
		expect(clearLine(world, { ...from, y: b.top + 20 }, { ...to, y: b.top + 20 })).toBe(true);
	});
});

/** Steps the alert `seconds` with the same quarry. */
function run(alert: Alert, eye: Vec3, look: Quat, quarry: Seen, seconds: number) {
	let a = alert;
	const raised: string[] = [];
	for (let k = 0; k < Math.round((seconds * 1000) / STEP_MS); k++) {
		const step = stepAlert(a, world, eye, look, quarry, STEP_MS);
		a = step.alert;
		if (step.raised) raised.push(step.raised);
	}
	return { alert: a, raised };
}

describe('its alert states, as in Metal Gear', () => {
	const behind = facing(eyeUp, { x: -400, y: 50, z: boulevard });
	const unseenPilot: Seen = { position: street, afoot: true };

	it('unaware, a quiet pilot behind it stays unheard', () => {
		const out = run(createAlert(), eyeUp, behind, unseenPilot, 3);
		expect(out.alert.state).toBe('unaware');
		expect(out.raised).toEqual([]);
	});

	it('a noise it hears: heard, once, at the sound', () => {
		const bang = { at: street, reach: 400 };
		const out = run(createAlert(), eyeUp, behind, { ...unseenPilot, noise: [bang] }, 1);
		expect(out.alert.state).toBe('heard');
		expect(out.alert.at).toEqual(street);
		expect(out.raised).toEqual(['heard']);
	});

	it('heard, and nothing more: back about its sweep in time', () => {
		const once = stepAlert(
			createAlert(),
			world,
			eyeUp,
			behind,
			{
				...unseenPilot,
				noise: [{ at: street, reach: 400 }]
			},
			STEP_MS
		).alert;
		expect(run(once, eyeUp, behind, unseenPilot, ALERT.heardMs / 1000 - 1).alert.state).toBe(
			'heard'
		);
		expect(run(once, eyeUp, behind, unseenPilot, ALERT.heardMs / 1000 + 1).alert.state).toBe(
			'unaware'
		);
	});

	it('seen: spotted, once, after a moment, not at a glimpse', () => {
		const look = facing(eyeUp, street);
		const glimpse = run(createAlert(), eyeUp, look, unseenPilot, 0.1);
		expect(glimpse.alert.state).toBe('unaware');
		const out = run(createAlert(), eyeUp, look, unseenPilot, 1);
		expect(out.alert.state).toBe('spotted');
		expect(out.raised).toEqual(['spotted']);
	});

	it('spotted, out of sight: it keeps you a while, then searches where it had you', () => {
		const look = facing(eyeUp, street);
		const spotted = run(createAlert(), eyeUp, look, unseenPilot, 1).alert;
		const gone = run(spotted, eyeUp, behind, unseenPilot, ALERT.lostMs / 1000 - 1);
		expect(gone.alert.state).toBe('spotted');
		const lost = run(spotted, eyeUp, behind, unseenPilot, ALERT.lostMs / 1000 + 1);
		expect(lost.alert.state).toBe('heard');
		expect(lost.alert.at).toEqual(street);
		expect(lost.raised).toEqual([]);
	});
});

describe('the city intruder, hearing (#449)', () => {
	const hearing = roamRules(world, undefined, 1, ALERT);
	const deaf = roamRules(world, undefined, 1);
	function lead(at: Vec3): Lead {
		return {
			travelled: 0,
			position: at,
			before: at,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: true,
			health: createHealth('leader')
		};
	}
	function fly(rules: typeof hearing, start: Vec3, quarry: (l: Lead) => Quarry, seconds: number) {
		let l = startRoam(lead(start), rules);
		const actions = new Set<string>();
		const raised: string[] = [];
		for (let k = 0; k < Math.round((seconds * 1000) / STEP_MS); k++) {
			const step = stepRoam(l, rules, quarry(l), STEP_MS);
			l = step.lead;
			actions.add(l.roam!.brain.action ?? 'none');
			if (step.raised) raised.push(step.raised);
		}
		return { lead: l, actions, raised };
	}

	it('off, it is #411s: no alert, and it hunts a pilot it never saw', () => {
		// A pilot in the open, in the mood: it hunts whether or not it could see them.
		const pilot: Quarry = { position: street, afoot: true, forward: null };
		const out = fly(deaf, { x: -200, y: 50, z: boulevard }, () => pilot, 6);
		expect(out.lead.roam!.alert).toBeUndefined();
		expect(out.actions.has('hunt')).toBe(true);
	});

	it('on, it hunts only a pilot it has spotted', () => {
		// A silent pilot in the open just past its sight, inside a hunt's reach:
		// deaf, it hunts them; hearing, it never saw them.
		const far = { x: 0, y: 0, z: boulevard };
		const pilot: Quarry = { position: far, afoot: true, forward: null };
		const start = { x: -ALERT.sight.foot - 60, y: 50, z: boulevard };
		expect(fly(deaf, start, () => pilot, 2).actions.has('hunt')).toBe(true);
		const quiet = fly(hearing, start, () => pilot, 2);
		expect(quiet.actions.has('hunt')).toBe(false);
		expect(quiet.lead.roam!.alert!.state).toBe('unaware');
	});

	it('a noise draws it, and once it sees the pilot it spots them and hunts', () => {
		const start = { x: -400, y: 50, z: boulevard };
		const pilot: Quarry = {
			position: street,
			afoot: true,
			forward: null,
			noise: [{ at: street, reach: 600 }]
		};
		const out = fly(hearing, start, () => pilot, 12);
		expect(out.raised[0]).toBe('heard');
		expect(out.raised).toContain('spotted');
		expect(out.actions.has('hunt')).toBe(true);
	});
});

describe('shot from out of sight (#1486)', () => {
	const shooter = { x: 1000, y: 40, z: 0 };
	it('raises an unaware foe to heard, its point where the shot was fired', () => {
		const a = shotFrom(createAlert(), shooter);
		expect(a.state).toBe('heard');
		expect(a.at).toEqual(shooter);
		expect(a.ms).toBe(0);
	});
	it("moves a heard foe's point to the new shot, and makes a world lead one on the player", () => {
		const was: Alert = {
			...createAlert(),
			state: 'heard',
			at: { x: 0, y: 0, z: 0 },
			ms: 4000,
			world: true
		};
		const a = shotFrom(was, shooter);
		expect(a.state).toBe('heard');
		expect(a.at).toEqual(shooter);
		expect(a.ms).toBe(0);
		expect(a.world).toBeUndefined();
	});
	it('leaves a foe that has spotted the player as it was', () => {
		const was: Alert = { ...createAlert(), state: 'spotted', at: { x: 5, y: 0, z: 5 }, ms: 100 };
		expect(shotFrom(was, shooter)).toBe(was);
	});
});

describe('a spotted foe and your fire (#2069)', () => {
	const eye = { x: 0, y: 20, z: 0 };
	const last = { x: 380, y: 20, z: 10 };
	const face = lookRotation({ x: 0, y: 0, z: 1 });
	/** Spotted, out of its sight: a look not due for a long while. */
	const lost: Alert = {
		...createAlert(),
		state: 'spotted',
		at: last,
		sees: false,
		lookMs: 1e9,
		ms: 5000
	};
	const firing = (position: Vec3): Seen => ({
		position,
		afoot: false,
		noise: noises({
			...quiet,
			position,
			afoot: false,
			rounds: [{ x: 3, y: 18, z: 2 }]
		})
	});

	it('keeps to the gun it hears, not where the round lands beside it', () => {
		const machine = { x: 400, y: 20, z: 0 };
		const { alert } = stepAlert(lost, world, eye, face, firing(machine), STEP_MS);
		expect(alert.state).toBe('spotted');
		expect(alert.at).toEqual(machine);
	});

	it('out of the gun’s earshot, rounds landing by it do not keep it on you', () => {
		const machine = { x: 800, y: 20, z: 0 };
		let a = lost;
		for (let ms = 0; ms < 10_000; ms += STEP_MS) {
			a = stepAlert(a, world, eye, face, firing(machine), STEP_MS).alert;
			if (a.state === 'spotted') expect(a.at).toEqual(last);
		}
		expect(a.state).toBe('heard');
	});
});

describe('spotted foe regaining sight before lostMs (#2094)', () => {
	const look = facing(eyeUp, street);
	const behind = facing(eyeUp, { x: -400, y: 50, z: boulevard });
	const pilot: Seen = { position: street, afoot: true };
	const gruntAlert = skilled(roamRules(world, undefined, 1, ALERT), 'tactical').rules.alert!;

	function stepSeries(
		tuning: AlertTuning,
		phases: readonly { readonly look: Quat; readonly quarry: Seen; readonly seconds: number }[]
	) {
		let a = createAlert();
		const raised: string[] = [];
		const droppedWhileSeeing: number[] = [];
		let tMs = 0;
		for (const phase of phases) {
			const steps = Math.round((phase.seconds * 1000) / STEP_MS);
			for (let k = 0; k < steps; k++) {
				const was = a.state;
				const step = stepAlert(a, world, eyeUp, phase.look, phase.quarry, STEP_MS, tuning);
				tMs += STEP_MS;
				a = step.alert;
				if (step.raised) raised.push(step.raised);
				if (was === 'spotted' && a.state !== 'spotted' && a.sees) droppedWhileSeeing.push(tMs);
			}
		}
		return { alert: a, raised, droppedWhileSeeing };
	}

	it('a grunt keeps you spotted when you duck away for 2 s and step back into view', () => {
		const reappear: Seen = { position: { x: 10, y: 0, z: boulevard }, afoot: true };
		const out = stepSeries(gruntAlert, [
			{ look, quarry: pilot, seconds: 2 },
			{ look: behind, quarry: pilot, seconds: 2 },
			{ look, quarry: reappear, seconds: 4 }
		]);
		expect(out.droppedWhileSeeing).toEqual([]);
		expect(out.raised).toEqual(['spotted']);
		expect(out.alert.state).toBe('spotted');
		expect(out.alert.at).toEqual(reappear.position);
	});

	it('an officer keeps you spotted when you duck away for 4.8 s and step back into view', () => {
		const out = stepSeries(ALERT, [
			{ look, quarry: pilot, seconds: 1 },
			{ look: behind, quarry: pilot, seconds: 4.8 },
			{ look, quarry: pilot, seconds: 2 }
		]);
		expect(out.droppedWhileSeeing).toEqual([]);
		expect(out.raised).toEqual(['spotted']);
		expect(out.alert.state).toBe('spotted');
	});

	it('a grunt that genuinely loses you past lostMs still drops to heard and re-spots on return', () => {
		const out = stepSeries(gruntAlert, [
			{ look, quarry: pilot, seconds: 2 },
			{ look: behind, quarry: pilot, seconds: 3 },
			{ look, quarry: pilot, seconds: 2 }
		]);
		expect(out.droppedWhileSeeing).toEqual([]);
		expect(out.raised).toEqual(['spotted', 'spotted']);
		expect(out.alert.state).toBe('spotted');
	});
});

describe('outdoor pilot on depot apron, podium terrace, or prefab corner (#2146)', () => {
	const shipped = shippedCity('', 5);
	const shippedWorld = roamWorld(shipped, cityWorld(shipped));
	const shippedRules = cityRoam(shippedWorld, CITY_BEHAVIOUR, '')!;

	/** Picks an unobstructed eye 30 m away overlooking `spot`. */
	function clearEye(spot: Vec3, dy = 6): Vec3 | null {
		const target = { x: spot.x, y: spot.y + 1.4, z: spot.z };
		for (let i = 0; i < 16; i++) {
			const a = (i / 16) * Math.PI * 2;
			const eye = {
				x: spot.x + Math.cos(a) * 30,
				y: spot.y + dy,
				z: spot.z + Math.sin(a) * 30
			};
			if (clearLine(shippedWorld, eye, target)) return eye;
		}
		return null;
	}

	function findApronSpot(): { spot: Vec3; eye: Vec3 } {
		for (const b of shipped.buildings) {
			if (!b.bunker) continue;
			const { lot } = b;
			const h = b.bunker.house;
			const xs = [lot.x0 + 2, (lot.x0 + lot.x1) / 2, lot.x1 - 2];
			const zs = [lot.z0 + 2, (lot.z0 + lot.z1) / 2, lot.z1 - 2];
			for (const x of xs)
				for (const z of zs) {
					if (x >= h.x0 - 2 && x <= h.x1 + 2 && z >= h.z0 - 2 && z <= h.z1 + 2) continue;
					const spot = { x, y: b.bunker.ground, z };
					const eye = clearEye(spot, 5);
					if (eye) return { spot, eye };
				}
		}
		throw new Error('no clear depot apron spot found');
	}

	function findTerraceSpot(archetype: 'podium' | 'stepped'): { spot: Vec3; eye: Vec3 } {
		for (const b of shipped.buildings) {
			if (b.archetype !== archetype || b.depot || b.prefab || b.parts.length < 2) continue;
			const p0 = b.parts[0]!;
			const p1 = b.parts[1]!;
			if (p0.shape !== 'box') continue;
			const candidates: [number, number][] = [
				[p0.x0 + 1.5, (p0.z0 + p0.z1) / 2],
				[p0.x1 - 1.5, (p0.z0 + p0.z1) / 2],
				[(p0.x0 + p0.x1) / 2, p0.z0 + 1.5],
				[(p0.x0 + p0.x1) / 2, p0.z1 - 1.5]
			];
			for (const [x, z] of candidates) {
				if (x <= b.lot.x0 + 1 || x >= b.lot.x1 - 1 || z <= b.lot.z0 + 1 || z >= b.lot.z1 - 1)
					continue;
				if (x >= p1.x0 - 1 && x <= p1.x1 + 1 && z >= p1.z0 - 1 && z <= p1.z1 + 1) continue;
				const spot = { x, y: p0.y1, z };
				const eye = clearEye(spot, 6);
				if (eye) return { spot, eye };
			}
		}
		throw new Error(`no clear ${archetype} terrace spot found`);
	}

	function findPrefabCornerSpot(): { spot: Vec3; eye: Vec3 } {
		for (const b of shipped.buildings) {
			if (!b.prefab) continue;
			const { lot } = b;
			const corners: [number, number][] = [
				[lot.x0 + 1.5, lot.z0 + 1.5],
				[lot.x1 - 1.5, lot.z0 + 1.5],
				[lot.x0 + 1.5, lot.z1 - 1.5],
				[lot.x1 - 1.5, lot.z1 - 1.5]
			];
			for (const [x, z] of corners) {
				const insideAnyPart = b.parts.some(
					(p) => x >= p.x0 - 1 && x <= p.x1 + 1 && z >= p.z0 - 1 && z <= p.z1 + 1
				);
				if (insideAnyPart) continue;
				const spot = { x, y: b.parts[0]!.y0, z };
				const eye = clearEye(spot, 5);
				if (eye) return { spot, eye };
			}
		}
		throw new Error('no clear prefab corner spot found');
	}

	it('sees a pilot standing outdoors on a bunker depot apron, podium terrace, stepped terrace, and prefab corner', () => {
		const shippedSolid = roamWorld(shipped, cityWorld(shipped), false);
		for (const { spot, eye } of [
			findApronSpot(),
			findTerraceSpot('podium'),
			findTerraceSpot('stepped'),
			findPrefabCornerSpot()
		]) {
			expect(sheltered(shippedWorld, spot)).toBe(false);
			expect(sheltered(shippedSolid, spot)).toBe(false);
			expect(sees(shippedWorld, eye, facing(eye, spot), { position: spot, afoot: true })).toBe(
				true
			);
			expect(sees(shippedSolid, eye, facing(eye, spot), { position: spot, afoot: true })).toBe(
				true
			);
		}
	});

	it('still treats a pilot inside a bunker blockhouse or underground bunker room as sheltered, and outside a chamfer/wedge/lobby as outdoors', () => {
		const depot = shipped.buildings.find((b) => b.bunker)!;
		expect(
			sheltered(shippedWorld, {
				x: (depot.bunker!.house.x0 + depot.bunker!.house.x1) / 2,
				y: depot.bunker!.floor,
				z: (depot.bunker!.house.z0 + depot.bunker!.house.z1) / 2
			})
		).toBe(true);
		expect(sheltered(shippedWorld, depot.bunker!.rack)).toBe(true);

		const chamfer = shipped.buildings.find((b) => !b.prefab && b.archetype === 'chamfer')!;
		const chamferCorner = {
			x: chamfer.lot.x0 + 0.6,
			y: chamfer.parts[0]!.y0,
			z: chamfer.lot.z0 + 0.6
		};
		expect(sheltered(shippedWorld, chamferCorner)).toBe(false);

		const wedge = shipped.buildings.find((b) => !b.prefab && b.archetype === 'wedge')!;
		const wp = wedge.parts[0]!;
		const wx = (wp.x0 + wp.x1) / 2;
		const wz = (wp.z0 + wp.z1) / 2;
		const roofSpot = { x: wx, y: wallTopAt(wp, wx, wz), z: wz };
		expect(sheltered(shippedWorld, roofSpot)).toBe(false);
		expect(sheltered(shippedWorld, { x: wx, y: wp.y0 + 1, z: wz })).toBe(true);
	});

	it('an officer overlooking a depot apron spots and hunts the pilot instead of ignoring them', () => {
		const { spot, eye } = findApronSpot();
		const look = facing(eye, spot);
		let officer: Lead = startRoam(
			{
				travelled: 0,
				position: eye,
				before: eye,
				orientation: look,
				moving: true,
				health: createHealth('heavy'),
				role: 'officer',
				walker: { stand: 6, grounded: true, stride: 0, hopMs: 0 }
			},
			shippedRules,
			5
		);
		officer = { ...officer, roam: { ...officer.roam!, whim: 0.9, whimTarget: 0.9, whimMs: 1e9 } };
		const quarry: Quarry = {
			position: spot,
			afoot: true,
			forward: null,
			parked: { x: spot.x + 80, y: spot.y, z: spot.z }
		};
		let shots = 0;
		for (let ms = 0; ms < 5000; ms += STEP_MS) {
			const step = stepRoam(officer, shippedRules, quarry, STEP_MS);
			officer = step.lead;
			shots += step.shots.filter((s) => s.kind === 'pulse').length;
		}
		expect(officer.roam!.alert?.state).toBe('spotted');
		expect(officer.roam!.brain.action).toBe('hunt');
		expect(shots).toBeGreaterThan(0);
	});
});
