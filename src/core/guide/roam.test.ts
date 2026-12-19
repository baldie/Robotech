import { describe, expect, it } from 'vitest';
import { CITY_ACTIONS, CITY_BEHAVIOUR } from '../ai/behaviour';
import { cityProxies } from '../city/biome';
import { cityLayout } from '../city/layout';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { length, rotateVector, sub, type Vec3 } from '../math';
import type { Lead } from './lead';
import { deadlyRoam, DEATH, fireKillsPilot, fireOnMachine, segmentDistance } from '../death/death';
import { lookRotation } from '../mission/sequencer';
import { ALERT } from './alert';
import { cityRoam } from './cityRoam';
import { leadFlying } from './trail';
import { REGULT } from '../mind/regult';
import type { Role } from '../waves/waves';
import { skilled } from './skill';
import { DWELL_MS, HAVOC_SHARE, spread, STREETS } from './roam.checks';
import {
	FACE_FIRE,
	faceFireEnabled,
	faces,
	nearestNode,
	pickWall,
	ROAM,
	roamEnabled,
	roamRules,
	roamWhim,
	roamWorld,
	sheltered,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules,
	type RoamShot
} from './roam';

const layout = cityLayout(7);
const proxies = cityProxies(layout);
const world = roamWorld(layout, proxies);
const rules = roamRules(world);
const boulevard = layout.streets.find((s) => s.median > 0)!.at;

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

/**
 * A pilot on foot far off, indoors: nothing to fear or hunt. (A Veritech
 * will not do: #411's intruder always knows where you are, and it charges a
 * Veritech once its prowl has brought it close, #585.)
 */
const den = world.buildings
	.filter((b) => b.top > 20)
	.map((b) => ({
		b,
		d: Math.hypot((b.lot.x0 + b.lot.x1) / 2 + 1100, (b.lot.z0 + b.lot.z1) / 2 + 650)
	}))
	.sort((p, q) => p.d - q.d)[0]!.b;
const far: Quarry = {
	position: { x: (den.lot.x0 + den.lot.x1) / 2, y: 4, z: (den.lot.z0 + den.lot.z1) / 2 },
	afoot: true,
	forward: null
};

interface Flown {
	lead: Lead;
	shots: { at: number; shot: RoamShot }[];
	blasts: { at: number; blast: Vec3 }[];
	actions: string[];
	path: Vec3[];
}

function fly(
	start: Lead,
	quarry: (t: number, l: Lead) => Quarry,
	seconds: number,
	r: RoamRules = rules
): Flown {
	let l = start;
	const out: Flown = { lead: l, shots: [], blasts: [], actions: [], path: [] };
	const steps = Math.round((seconds * 1000) / STEP_MS);
	for (let k = 0; k < steps; k++) {
		const t = k * STEP_MS;
		const step = stepRoam(l, r, quarry(t, l), STEP_MS);
		l = step.lead;
		for (const shot of step.shots) out.shots.push({ at: t, shot });
		for (const blast of step.blasts) out.blasts.push({ at: t, blast });
		out.actions.push(l.roam!.brain.action ?? 'none');
		out.path.push(l.position);
	}
	out.lead = l;
	return out;
}

/** Distance from (x, z) to the nearest street's centre line. */
function offStreet(p: Vec3): number {
	let best = Infinity;
	for (const s of layout.streets)
		best = Math.min(best, Math.abs((s.axis === 'x' ? p.z : p.x) - s.at));
	return best;
}

const onBoulevard = { x: 200, y: 48, z: boulevard };

describe('the city intruder at large (#411)', () => {
	it('is on unless ?roam=off', () => {
		expect(roamEnabled('')).toBe(true);
		expect(roamEnabled('?roam=off')).toBe(false);
		expect(roamEnabled('?roam=on')).toBe(true);
		expect(roamEnabled('?roam=hunt')).toBe(true);
		expect(roamWhim('?roam=hunt')).toBe(1);
		expect(roamWhim('')).toBeNull();
	});

	it('reads the street grid and every building with its own boxes', () => {
		expect(world.xs.length).toBe(layout.streets.filter((s) => s.axis === 'z').length);
		expect(world.zs.length).toBe(layout.streets.filter((s) => s.axis === 'x').length);
		expect([...world.xs]).toEqual([...world.xs].sort((a, b) => a - b));
		layout.buildings.forEach((b, i) =>
			expect(world.buildings[i]!.boxes.length).toBe(b.parts.length)
		);
		// The first part's box stands on its lot.
		const b = world.buildings[10]!;
		const c = b.boxes[0]!.center;
		expect(c.x).toBeGreaterThanOrEqual(b.lot.x0);
		expect(c.x).toBeLessThanOrEqual(b.lot.x1);
	});

	it('starts at the intersection nearest where its route left it', () => {
		const l = startRoam(lead(onBoulevard), rules);
		expect(l.roam!.node).toEqual(nearestNode(world, onBoulevard));
		expect(world.zs[l.roam!.node.j]).toBe(boulevard);
	});

	it('roams the streets, never through a block, clear of the gantries, highway and skybridges', () => {
		expect(sheltered(world, far.position)).toBe(true);
		const run = fly(startRoam(lead(onBoulevard), rules), () => far, 120);
		const settled = run.path.slice(Math.round(10000 / STEP_MS));
		for (const p of settled) {
			expect(offStreet(p)).toBeLessThan(13);
			expect(p.y).toBeGreaterThan(38);
		}
		// It goes somewhere.
		const first = settled[0]!;
		const reach = Math.max(...settled.map((p) => Math.hypot(p.x - first.x, p.z - first.z)));
		expect(reach).toBeGreaterThan(300);
		expect(run.actions).toContain('wander');
	});

	describe('spreads its havoc over the city while the player is absent (#691)', () => {
		// A sample; roam.sweep.test.ts runs every seed. Seed 11's walker, salt 1,
		// is the one that sat on an intersection, turning round every step.
		const cases = [
			[7, false, 0],
			[11, true, 1]
		] as const;
		for (const [seed, walker, salt] of cases)
			it(`city ${seed}, ${walker ? 'walking' : 'flying'}: on the move between short spells`, () => {
				const s = spread(seed, walker, salt, 5);
				expect(s.unaware).toBe(true);
				expect(s.dwellMs).toBeLessThanOrEqual(DWELL_MS);
				expect(s.streets).toBeGreaterThanOrEqual(STREETS);
				expect(s.havocShare).toBeLessThanOrEqual(HAVOC_SHARE);
			});
	});

	it('shoots up buildings in bursts with pauses, and the cannon once a spell', () => {
		const run = fly(startRoam(lead(onBoulevard), rules), () => far, 90);
		expect(run.actions).toContain('havoc');
		const pulses = run.shots.filter((s) => s.shot.kind === 'pulse');
		expect(pulses.length).toBeGreaterThan(30);
		// Every round lands on a building's wall: on a box of the building it
		// chose, or on what stands out from its front (a canopy, a sign) when
		// that is in the way from the forearm it left (#1331).
		for (const { shot } of pulses) {
			expect(shot.lands).toBe('world');
			const inside = world.buildings.some(
				(b) =>
					shot.to.x > b.lot.x0 - 5 &&
					shot.to.x < b.lot.x1 + 5 &&
					shot.to.z > b.lot.z0 - 5 &&
					shot.to.z < b.lot.z1 + 5
			);
			expect(inside, JSON.stringify(shot)).toBe(true);
		}
		// Bursts: rounds 70 ms apart, then a pause of half a second or more.
		const times = pulses.map((s) => s.at);
		const gaps = times.slice(1).map((t, i) => t - times[i]!);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(ROAM.roundMs - STEP_MS);
		expect(gaps.filter((g) => g >= ROAM.gapMs[0] - STEP_MS).length).toBeGreaterThan(3);
		// Never more than one burst's worth a second, and long quiet spells between spells.
		for (let t = 0; t < 90000; t += 1000) {
			const inSecond = times.filter((x) => x >= t && x < t + 1000).length;
			expect(inSecond).toBeLessThanOrEqual(Math.ceil(1000 / ROAM.roundMs) + 1);
		}
		expect(gaps.filter((g) => g > 4000).length).toBeGreaterThan(1);
		// The impact cannon: a pair, and they burst.
		const cannon = run.shots.filter((s) => s.shot.kind === 'cannon');
		expect(cannon.length).toBeGreaterThanOrEqual(2);
		expect(run.blasts.length).toBeGreaterThanOrEqual(2);
	});

	it('picks a wall that fronts its street, within reach', () => {
		const l = fly(startRoam(lead(onBoulevard), rules), () => far, 8).lead;
		let n = 0;
		const rnd = () => ((n = (n * 9301 + 49297) % 233280), n / 233280);
		const wall = pickWall(world, l.roam!, l.position, ROAM, rnd);
		expect(wall).not.toBeNull();
		const d = Math.hypot(wall!.from.x - l.position.x, wall!.from.z - l.position.z);
		expect(d).toBeLessThan(ROAM.reach[1] + 60);
		expect(wall!.from.y).toBeGreaterThan(4);
	});

	it('comes after a Veritech close by and fires on it (#585)', () => {
		const start = fly(startRoam(lead(onBoulevard), rules), () => far, 6).lead;
		const veritech: Quarry = {
			position: { x: start.position.x - 260, y: 40, z: boulevard },
			afoot: false,
			forward: { x: 1, y: 0, z: 0 }
		};
		const calm = { ...start, roam: { ...start.roam!, whim: 0.1, whimTarget: 0.1, whimMs: 1e9 } };
		const run = fly(calm, () => veritech, 12);
		// #411's intruder always knows where you are: it charges, whatever its mood.
		expect(run.actions).toContain('hunt');
		expect(run.actions).not.toContain('wary');
		const gap = (p: Vec3) => Math.hypot(p.x - veritech.position.x, p.z - veritech.position.z);
		expect(Math.min(...run.path.map(gap))).toBeLessThan(gap(start.position) - 60);
		const near = run.shots.filter(
			({ shot }) => segmentDistance(shot.from, shot.to, veritech.position) < 30
		);
		expect(near.length).toBeGreaterThan(0);
	});

	it('prowls back toward a pilot on foot who is far off', () => {
		const pilot = { x: onBoulevard.x - 800, y: 0, z: boulevard + 22 };
		const calm = startRoam(lead(onBoulevard), rules);
		const run = fly(
			{ ...calm, roam: { ...calm.roam!, whim: 0, whimTarget: 0, whimMs: 1e9 } },
			() => ({ position: pilot, afoot: true, forward: null }),
			60
		);
		const nearest = Math.min(...run.path.map((p) => Math.hypot(p.x - pilot.x, p.z - pilot.z)));
		expect(nearest).toBeLessThan(ROAM.prowl + 60);
	});

	it('is not afraid of a pilot on foot', () => {
		const start = startRoam(lead(onBoulevard), rules);
		const pilot = { x: onBoulevard.x - 90, y: 0, z: boulevard + 20 };
		const run = fly(start, () => ({ position: pilot, afoot: true, forward: null }), 20);
		expect(run.actions).not.toContain('wary');
	});

	describe('hunting a pilot on foot', () => {
		// In the mood, and staying in it.
		const moody = (l: Lead): Lead => ({
			...l,
			roam: { ...l.roam!, whim: 0.9, whimTarget: 0.9, whimMs: 1e9 }
		});
		const start = moody(startRoam(lead(onBoulevard), rules));
		// A pilot on the boulevard's sidewalk, out in the open.
		const pilot = { x: onBoulevard.x - 240, y: 0, z: boulevard + 22 };
		const out: Quarry = { position: pilot, afoot: true, forward: null };

		it('comes after them, telegraphs, then walks its fire in, never onto them', () => {
			expect(sheltered(world, pilot)).toBe(false);
			const run = fly(start, () => out, 16);
			expect(run.actions).toContain('hunt');
			const began = run.actions.indexOf('hunt') * STEP_MS;
			const huntShots = run.shots.filter((s) => s.at >= began);
			expect(huntShots.length).toBeGreaterThan(0);
			// The telegraph: nothing for its first moments.
			expect(huntShots[0]!.at - began).toBeGreaterThanOrEqual(ROAM.telegraphMs - STEP_MS);
			const miss = (s: RoamShot) => Math.hypot(s.to.x - pilot.x, s.to.z - pilot.z);
			// The first burst lands wide; the last ones closer; none on them.
			expect(miss(huntShots[0]!.shot)).toBeGreaterThan(15);
			const last = huntShots.slice(-3).map((s) => miss(s.shot));
			expect(Math.max(...last)).toBeLessThan(miss(huntShots[0]!.shot));
			for (const { shot } of huntShots) expect(miss(shot)).toBeGreaterThan(ROAM.nearest - 0.5);
			// Room between bursts.
			const times = huntShots.map((s) => s.at);
			const gaps = times.slice(1).map((t, i) => t - times[i]!);
			expect(gaps.filter((g) => g >= ROAM.huntGapMs - STEP_MS).length).toBeGreaterThan(1);
		});

		it('with death on (#441), walks its fire onto them: a pilot who stays in the open is hit', () => {
			const deadly = deadlyRoam(rules);
			const run = fly(start, () => out, 20, deadly);
			const kill = run.shots.find(({ shot }) => fireKillsPilot([shot], [], pilot, DEATH));
			expect(kill).toBeDefined();
			// Not at once: the telegraph and the walk-in come first.
			const began = run.actions.indexOf('hunt') * STEP_MS;
			expect(kill!.at - began).toBeGreaterThan(ROAM.telegraphMs + 2 * ROAM.huntGapMs);
		});

		it('gives up on a pilot under a roof', () => {
			const hunting = fly(start, () => out, 6).lead;
			expect(hunting.roam!.brain.action).toBe('hunt');
			const b = world.buildings.find((x) => x.top > 20)!;
			const inside = { x: (b.lot.x0 + b.lot.x1) / 2, y: 4, z: (b.lot.z0 + b.lot.z1) / 2 };
			expect(sheltered(world, inside)).toBe(true);
			const run = fly(hunting, () => ({ position: inside, afoot: true, forward: null }), 5);
			// Not a round after the door.
			expect(
				run.shots.filter((s) => s.shot.kind === 'pulse' && run.actions[s.at / STEP_MS] === 'hunt')
			).toEqual([]);
			expect(run.actions.at(-1)).not.toBe('hunt');
		});

		it('gives up on a pilot far away', () => {
			const hunting = fly(start, () => out, 6).lead;
			const away = { x: hunting.position.x - 900, y: 0, z: boulevard + 22 };
			const run = fly(hunting, () => ({ position: away, afoot: true, forward: null }), 5);
			expect(run.actions.at(-1)).not.toBe('hunt');
		});

		it('leaves a pilot alone when not in the mood', () => {
			const calm = {
				...start,
				roam: { ...start.roam!, whim: 0.1, whimTarget: 0.1, whimMs: 1e9 }
			};
			const run = fly(calm, () => out, 10);
			expect(run.actions).not.toContain('hunt');
		});
	});

	it('marks the first round of every burst, for its sound (#482)', () => {
		const run = fly(startRoam(lead(onBoulevard), rules), () => far, 90);
		const pulses = run.shots.filter((s) => s.shot.kind === 'pulse');
		const opens = pulses.filter((s) => s.shot.opens);
		expect(opens.length).toBeGreaterThan(3);
		// Each opening round follows a pause; no round inside a burst opens one.
		pulses.forEach((s, i) => {
			const gap = i === 0 ? Infinity : s.at - pulses[i - 1]!.at;
			if (s.shot.opens) expect(gap).toBeGreaterThan(ROAM.roundMs + STEP_MS);
			else expect(gap).toBeLessThanOrEqual(ROAM.roundMs + STEP_MS);
		});
		expect(run.shots.filter((s) => s.shot.kind === 'cannon' && s.shot.opens)).toEqual([]);
	});

	it('sounds its joints as it turns sharply, never every step (#482)', () => {
		let l = startRoam(lead(onBoulevard), rules);
		const creaks: number[] = [];
		const steps = Math.round(90000 / STEP_MS);
		for (let k = 0; k < steps; k++) {
			const step = stepRoam(l, rules, far, STEP_MS);
			l = step.lead;
			if (step.creaked) creaks.push(k * STEP_MS);
		}
		// It turns at corners and swings to new walls: heard, but no rattle.
		expect(creaks.length).toBeGreaterThan(3);
		expect(creaks.length).toBeLessThan(90000 / 1200);
		const gaps = creaks.slice(1).map((t, i) => t - creaks[i]!);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1200);
	});

	describe('finding the parked Veritech (#451)', () => {
		const eyes = deadlyRoam(roamRules(world, undefined, null, ALERT));
		// The pilot far off, under a roof: nothing to hunt but the machine.
		const b = world.buildings.find((x) => x.top > 20 && x.lot.x0 > 600)!;
		const indoors = { x: (b.lot.x0 + b.lot.x1) / 2, y: 4, z: (b.lot.z0 + b.lot.z1) / 2 };
		const facing = (l: Lead): Lead => ({
			...l,
			roam: { ...l.roam!, whim: 0.2, whimTarget: 0.2, whimMs: 1e9 }
		});
		const start = facing(startRoam(lead(onBoulevard), eyes));
		function watch(parked: Vec3, seconds: number) {
			let l = start;
			let onParked = 0;
			let hits = 0;
			let spottedAt = -1;
			const centre = { ...parked, y: parked.y + 4 };
			for (let k = 0; k < (seconds * 1000) / STEP_MS; k++) {
				const step = stepRoam(
					l,
					eyes,
					{ position: indoors, afoot: true, forward: null, parked },
					STEP_MS
				);
				l = step.lead;
				if (step.onParked) onParked++;
				if (fireOnMachine(step.shots, step.blasts, centre, DEATH).damage > 0) hits++;
				if (spottedAt < 0 && l.roam!.parked?.spotted) spottedAt = k * STEP_MS;
			}
			return { lead: l, onParked, hits, spottedAt };
		}

		it('spots a machine parked in plain sight, charges it and shoots it up, mood or not', () => {
			expect(sheltered(world, indoors)).toBe(true);
			// On the boulevard ahead of it, standing in the open.
			const parked = { x: onBoulevard.x - 200, y: 4, z: boulevard + 8 };
			const seen = watch(parked, 25);
			expect(seen.spottedAt).toBeGreaterThanOrEqual(0);
			expect(seen.onParked).toBeGreaterThan(0);
			expect(seen.hits).toBeGreaterThan(0);
		});

		it('never finds one it cannot see: a parked Veritech makes no noise', () => {
			// Inside a block, walls all round.
			const hidden = { ...indoors, y: 0 };
			const seen = watch(hidden, 15);
			expect(seen.spottedAt).toBe(-1);
			expect(seen.onParked).toBe(0);
		});

		it('goes for the pilot instead once it has them in the open', () => {
			const parked = { x: onBoulevard.x - 200, y: 4, z: boulevard + 8 };
			const pilot = { x: onBoulevard.x - 120, y: 0, z: boulevard + 22 };
			let l = start;
			let onParked = 0;
			for (let k = 0; k < 600; k++) {
				const step = stepRoam(
					l,
					eyes,
					{ position: pilot, afoot: true, forward: null, parked },
					STEP_MS
				);
				l = step.lead;
				if (l.roam!.alert?.state === 'spotted' && step.onParked) onParked++;
			}
			expect(l.roam!.alert?.state).toBe('spotted');
			expect(onParked).toBe(0);
		});
	});

	describe('fighting the Veritech, by what it sees and hears (#585)', () => {
		const eyes = roamRules(world, undefined, null, ALERT);
		// Out of the mood, and staying out of it: spotted, it charges anyway.
		const calm = (l: Lead): Lead => ({
			...l,
			roam: { ...l.roam!, whim: 0.1, whimTarget: 0.1, whimMs: 1e9 }
		});
		const base = fly(startRoam(lead(onBoulevard), eyes), () => far, 6, eyes).lead;
		/** The intruder where `base` left it, turned to face `at`. */
		const facing = (at: Vec3): Lead => {
			const d = { x: at.x - base.position.x, y: 0, z: at.z - base.position.z };
			const n = Math.hypot(d.x, d.z);
			return calm({ ...base, orientation: lookRotation({ x: d.x / n, y: 0, z: d.z / n }) });
		};
		// Fighter flying over the boulevard; Guardian and Battloid on their legs in it.
		const modes = [
			{ mode: 'Fighter', y: 90, reach: ALERT.hear.fly },
			{ mode: 'Guardian', y: 6, reach: ALERT.hear.stand },
			{ mode: 'Battloid', y: 9, reach: ALERT.hear.stride }
		] as const;

		function engage(start: Lead, veritech: Quarry, seconds: number, r: RoamRules) {
			let l = start;
			const raised: string[] = [];
			const actions: string[] = [];
			const gaps: number[] = [];
			let near = 0;
			let hits = 0;
			for (let k = 0; k < (seconds * 1000) / STEP_MS; k++) {
				const step = stepRoam(l, r, veritech, STEP_MS);
				l = step.lead;
				if (step.raised) raised.push(step.raised);
				actions.push(l.roam!.brain.action ?? 'none');
				gaps.push(length(sub(l.position, veritech.position)));
				for (const shot of step.shots)
					if (segmentDistance(shot.from, shot.to, veritech.position) < 30) near++;
				if (fireOnMachine(step.shots, step.blasts, veritech.position, DEATH).damage > 0) hits++;
			}
			return { lead: l, raised, actions, gaps, near, hits };
		}

		for (const { mode, y, reach } of modes) {
			it(`spotted in ${mode}, it charges and fires on it, whatever its mood`, () => {
				const at = { x: base.position.x - 300, y, z: boulevard };
				const veritech: Quarry = {
					position: at,
					afoot: false,
					forward: { x: 1, y: 0, z: 0 },
					noise: [{ at, reach }]
				};
				const out = engage(facing(at), veritech, 15, eyes);
				expect(out.raised).toContain('spotted');
				expect(out.lead.roam!.alert!.state).toBe('spotted');
				expect(out.actions).toContain('hunt');
				expect(out.actions).not.toContain('wary');
				// It closes in, and it holds there, fighting.
				expect(Math.min(...out.gaps)).toBeLessThan(out.gaps[0]! - 80);
				expect(out.actions.at(-1)).toBe('hunt');
				expect(out.near).toBeGreaterThan(0);
			});
		}

		it('with death on (#441), its fire walks onto the machine: one that stays put is hit', () => {
			const at = { x: base.position.x - 300, y: 6, z: boulevard };
			const veritech: Quarry = {
				position: at,
				afoot: false,
				forward: { x: 1, y: 0, z: 0 },
				noise: [{ at, reach: ALERT.hear.stand }]
			};
			const out = engage(facing(at), veritech, 20, deadlyRoam(eyes));
			expect(out.hits).toBeGreaterThan(0);
		});

		it('a loud Veritech it cannot see draws it to look, and once it sees it, it charges', () => {
			// Behind it, down the boulevard, the afterburner lit.
			const at = { x: base.position.x + 600, y: 60, z: boulevard };
			const away = facing({ x: base.position.x - 600, y: 0, z: boulevard });
			const veritech: Quarry = {
				position: at,
				afoot: false,
				forward: { x: -1, y: 0, z: 0 },
				noise: [{ at, reach: ALERT.hear.boost }]
			};
			const out = engage(away, veritech, 25, eyes);
			expect(out.raised[0]).toBe('heard');
			expect(out.raised).toContain('spotted');
			expect(out.actions).toContain('hunt');
			expect(out.near).toBeGreaterThan(0);
		});

		it('unaware of a quiet Veritech it cannot see, it goes about its sweep', () => {
			// Parked inside a block close by, walls all round, its nose on the intruder.
			const b = world.buildings
				.filter((x) => x.top > 20)
				.map((x) => ({
					x,
					d: Math.hypot(
						(x.lot.x0 + x.lot.x1) / 2 - base.position.x,
						(x.lot.z0 + x.lot.z1) / 2 - base.position.z
					)
				}))
				.filter(({ d }) => d > 220 && d < 320)
				.sort((p, q) => p.d - q.d)[0]!.x;
			const at = { x: (b.lot.x0 + b.lot.x1) / 2, y: 4, z: (b.lot.z0 + b.lot.z1) / 2 };
			const out = engage(
				calm(base),
				{
					position: at,
					afoot: false,
					forward: null,
					noise: [{ at, reach: ALERT.hear.stand }]
				},
				6,
				eyes
			);
			expect(out.raised).toEqual([]);
			expect(out.lead.roam!.alert!.state).toBe('unaware');
			expect(out.actions).not.toContain('hunt');
			expect(out.actions).not.toContain('wary');
			expect(out.near).toBe(0);
		});
	});

	it('is the same every time', () => {
		const a = fly(startRoam(lead(onBoulevard), rules), () => far, 30);
		const b = fly(startRoam(lead(onBoulevard), rules), () => far, 30);
		expect(b.lead.position).toEqual(a.lead.position);
		expect(b.shots.length).toBe(a.shots.length);
	});

	it('scores its four actions from the table the editor edits', () => {
		expect(Object.keys(CITY_BEHAVIOUR).sort()).toEqual([...CITY_ACTIONS].sort());
	});
});

describe('fires only once faced (#1241)', () => {
	const at = { x: 0, y: 0, z: 0 };
	const ahead = { x: 0, y: 0, z: 0, w: 1 };

	it('is on unless ?facefire=off, and the rules carry it', () => {
		expect(faceFireEnabled('')).toBe(true);
		expect(faceFireEnabled('?facefire=off')).toBe(false);
		expect(rules.faceFire).toBe(FACE_FIRE);
	});

	it('faces a point within the tolerance on plan, whatever its height', () => {
		const off = (deg: number) => ({
			x: Math.sin((deg * Math.PI) / 180) * 100,
			y: 80,
			z: Math.cos((deg * Math.PI) / 180) * 100
		});
		expect(faces(at, ahead, off(0), FACE_FIRE)).toBe(true);
		expect(faces(at, ahead, off(5.9), FACE_FIRE)).toBe(true);
		expect(faces(at, ahead, off(-5.9), FACE_FIRE)).toBe(true);
		expect(faces(at, ahead, off(6.1), FACE_FIRE)).toBe(false);
		expect(faces(at, ahead, off(180), FACE_FIRE)).toBe(false);
		expect(faces(at, ahead, { x: 0, y: -40, z: 0 }, FACE_FIRE)).toBe(true);
	});

	/**
	 * How far off its torso, on plan, each round and shell of `seconds` left
	 * (rad), less what the shot's own spread allows: a round leaves from the
	 * muzzle, a few metres ahead of where it turns, and a cannon shell goes
	 * 1.5 m to one side of the burst's line.
	 */
	function offs(r: RoamRules, quarry: Quarry, start: Lead, seconds: number): number[] {
		let l = start;
		const out: number[] = [];
		for (let k = 0; k < (seconds * 1000) / STEP_MS; k++) {
			const step = stepRoam(l, r, quarry, STEP_MS);
			l = step.lead;
			const f = rotateVector(l.orientation, { x: 0, y: 0, z: 1 });
			for (const shot of step.shots) {
				// A round leaves a forearm at its side (#1331), so it crosses the
				// torso's line on its way: where it comes closest to it.
				let off = Infinity;
				let far = 0;
				for (let i = 0; i <= 200; i++) {
					const k = i / 200;
					const d = {
						x: shot.from.x + (shot.to.x - shot.from.x) * k - l.position.x,
						z: shot.from.z + (shot.to.z - shot.from.z) * k - l.position.z
					};
					far = Math.hypot(d.x, d.z);
					if (far < 20) continue;
					off = Math.min(off, Math.abs(Math.atan2(f.x * d.z - f.z * d.x, f.x * d.x + f.z * d.z)));
				}
				if (off === Infinity) continue;
				const side = shot.kind === 'cannon' ? Math.atan2(2.2, far) : 0;
				out.push(off - side);
			}
		}
		return out;
	}
	const moody = (l: Lead): Lead => ({
		...l,
		roam: { ...l.roam!, whim: 0.9, whimTarget: 0.9, whimMs: 1e9 }
	});
	const start = { x: 200, y: 48, z: boulevard };
	const veritech: Quarry = {
		position: { x: start.x - 260, y: 70, z: boulevard + 10 },
		afoot: false,
		forward: { x: 1, y: 0, z: 0 }
	};
	// A hair over the tolerance: a round leaves from the muzzle, 5 m ahead of where it turns.
	const SLACK = (1 * Math.PI) / 180;

	it('hunting the Veritech, every round leaves with its torso on the line', () => {
		const shots = offs(rules, veritech, moody(startRoam(lead(start), rules)), 20);
		expect(shots.length).toBeGreaterThan(30);
		for (const off of shots) expect(off).toBeLessThanOrEqual(FACE_FIRE + SLACK);
	});

	it('in a spell of havoc, every round and cannon shell too', () => {
		const shots = offs(rules, far, startRoam(lead(start), rules), 40);
		expect(shots.length).toBeGreaterThan(30);
		for (const off of shots) expect(off).toBeLessThanOrEqual(FACE_FIRE + SLACK);
	});

	it('switched off, it fires while it still turns', () => {
		const loose = { ...rules, faceFire: null };
		const shots = [
			...offs(loose, veritech, moody(startRoam(lead(start), loose)), 20),
			...offs(loose, far, startRoam(lead(start), loose), 40)
		];
		expect(Math.max(...shots)).toBeGreaterThan(FACE_FIRE + SLACK);
	});
});

describe('the wake while it joins the grid (#1475)', () => {
	it('a walker flying up off its line to join the grid is aloft, and its wake lays', () => {
		// In the middle of a block, below the roofs: off every street's line, so it climbs first.
		const b = world.buildings.find((k) => k.top > 30)!;
		const inBlock = { x: (b.lot.x0 + b.lot.x1) / 2, y: 13, z: (b.lot.z0 + b.lot.z1) / 2 };
		const walker = { stand: 13, grounded: true, stride: 0, hopMs: 5000 };
		const start = startRoam({ ...lead(inBlock), walker }, rules);
		const next = stepRoam(start, rules, far, STEP_MS).lead;
		expect(next.walker?.grounded).toBe(false);
		expect(next.walker?.aloft).toBe(true);
		expect(leadFlying(next)).toBe(true);
	});

	it('a walker on its line steps its legs: not aloft', () => {
		const walker = { stand: 13, grounded: true, stride: 0, hopMs: 5000 };
		const on = { ...onBoulevard, y: 13 };
		let l = startRoam({ ...lead(on), walker: { ...walker, aloft: true } }, rules);
		l = stepRoam(l, rules, far, STEP_MS).lead;
		expect(l.walker?.aloft).toBeFalsy();
		expect(leadFlying(l)).toBe(false);
	});
});

describe('hunt burst spacing after telegraph or cover (#2104)', () => {
	const live = cityRoam(world, CITY_BEHAVIOUR, '')!;
	const facingWest = lookRotation({ x: -1, y: 0, z: 0 });
	const veritech: Quarry = {
		position: { x: onBoulevard.x - 220, y: 40, z: boulevard },
		afoot: false,
		forward: { x: 1, y: 0, z: 0 }
	};

	function spawn(role: Role, seed = 0): Lead {
		const isBoss = role === 'boss';
		const at = { x: onBoulevard.x, y: isBoss ? 48 : REGULT.stand, z: boulevard };
		return startRoam(
			{
				...lead(at),
				orientation: facingWest,
				health: createHealth(role === 'tactical' ? 'grunt' : role === 'boss' ? 'leader' : 'heavy'),
				role,
				...(isBoss ? {} : { walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 } })
			},
			live,
			seed
		);
	}

	function firstHuntBurst(start: Lead, quarry: Quarry, seconds = 8): number[] {
		const run = fly(start, () => quarry, seconds, live);
		const began = run.actions.indexOf('hunt');
		expect(began).toBeGreaterThanOrEqual(0);
		const huntPulses = run.shots.filter((s) => s.shot.kind === 'pulse' && s.at >= began * STEP_MS);
		const openIdx = huntPulses.findIndex((s) => s.shot.opens);
		expect(openIdx).toBeGreaterThanOrEqual(0);
		const burst: number[] = [huntPulses[openIdx]!.at];
		for (let i = openIdx + 1; i < huntPulses.length; i++) {
			if (huntPulses[i]!.shot.opens) break;
			burst.push(huntPulses[i]!.at);
		}
		return burst;
	}

	for (const role of ['boss', 'officer', 'tactical', 'siege'] as const) {
		it(`${role} spaces every round of its opening hunt burst after telegraphing`, () => {
			const expectedRounds = skilled(live, role).rules.tuning.burstRounds;
			for (const seed of [0, 1, 2]) {
				const burst = firstHuntBurst(spawn(role, seed), veritech);
				expect(burst.length).toBe(expectedRounds);
				const gaps = burst.slice(1).map((t, i) => t - burst[i]!);
				expect(Math.min(...gaps)).toBeGreaterThanOrEqual(ROAM.roundMs - STEP_MS);
				expect(Math.max(...gaps)).toBeLessThanOrEqual(ROAM.roundMs + STEP_MS);
			}
		});
	}

	it('spaces every round of a hunt burst after waiting behind cover', () => {
		// Pilot on the boulevard in the open, then ducks behind cover (sheltered) until after
		// huntGapMs expires, then steps back out while the foe is still hunting.
		const openSpot = { x: onBoulevard.x - 160, y: 0, z: boulevard + 22 };
		expect(sheltered(world, openSpot)).toBe(false);
		const nearbyBuilding = world.buildings
			.filter((b) => b.top > 20)
			.sort(
				(a, b) =>
					Math.hypot(
						(a.lot.x0 + a.lot.x1) / 2 - openSpot.x,
						(a.lot.z0 + a.lot.z1) / 2 - openSpot.z
					) -
					Math.hypot((b.lot.x0 + b.lot.x1) / 2 - openSpot.x, (b.lot.z0 + b.lot.z1) / 2 - openSpot.z)
			)[0]!;
		const coverSpot = {
			x: (nearbyBuilding.lot.x0 + nearbyBuilding.lot.x1) / 2,
			y: 2,
			z: (nearbyBuilding.lot.z0 + nearbyBuilding.lot.z1) / 2
		};
		expect(sheltered(world, coverSpot)).toBe(true);

		let l = spawn('officer', 0);
		// Keep whim high so it hunts the pilot on foot.
		l = { ...l, roam: { ...l.roam!, whim: 0.9, whimTarget: 0.9, whimMs: 1e9 } };
		const openQuarry: Quarry = { position: openSpot, afoot: true, forward: null };
		const coverQuarry: Quarry = { position: coverSpot, afoot: true, forward: null };

		// Step until Burst 1 finishes (10 rounds fired and left returns to 0).
		let burst1Shots = 0;
		let t = 0;
		for (; t < 8000; t += STEP_MS) {
			const step = stepRoam(l, live, openQuarry, STEP_MS);
			l = step.lead;
			burst1Shots += step.shots.filter((s) => s.kind === 'pulse').length;
			if (burst1Shots >= ROAM.burstRounds && l.roam!.left === 0) break;
		}
		expect(burst1Shots).toBe(ROAM.burstRounds);
		expect(l.roam!.brain.action).toBe('hunt');

		// Wait in cover past huntGapMs so waitMs ticks past 0 while !exposed.
		const hideMs = ROAM.huntGapMs + 500;
		for (let h = 0; h < hideMs; h += STEP_MS) {
			l = stepRoam(l, live, coverQuarry, STEP_MS).lead;
		}
		expect(l.roam!.brain.action).toBe('hunt');
		// Step back out into the open and capture the next burst.
		const burst2: number[] = [];
		let started = false;
		for (let k = 0; k < Math.round(6000 / STEP_MS); k++) {
			const atMs = k * STEP_MS;
			const step = stepRoam(l, live, openQuarry, STEP_MS);
			l = step.lead;
			for (const shot of step.shots) {
				if (shot.kind !== 'pulse') continue;
				if (shot.opens) {
					if (started) {
						k = Infinity;
						break;
					}
					started = true;
				}
				if (started) burst2.push(atMs);
			}
		}
		expect(burst2.length).toBe(ROAM.burstRounds);
		const gaps = burst2.slice(1).map((ms, i) => ms - burst2[i]!);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(ROAM.roundMs - STEP_MS);
		expect(Math.max(...gaps)).toBeLessThanOrEqual(ROAM.roundMs + STEP_MS);
	});
});

it('records the selected foe without changing decisions, including skipped steps and resets', async () => {
	const { recorder, explain } = await import('../../ui/aiEditor/recorder');
	const log = recorder();
	const pod = startRoam({ ...lead(onBoulevard), id: 7 }, rules);
	const other = { ...pod, id: 8 };
	log.tick(0, [pod, other]);
	const step = stepRoam(pod, { ...rules, observe: log.observe }, far, STEP_MS);
	expect(step).toEqual(stepRoam(pod, rules, far, STEP_MS));
	stepRoam(other, { ...rules, observe: log.observe }, far, STEP_MS);
	log.tick(STEP_MS, [other, step.lead]);
	expect(log.latest()?.id).toBe(7);
	expect(log.latest()?.trace?.shots).toBe(step.shots.length);
	expect(explain(log.latest()!)).toContain('Guns ·');
	log.tick(2 * STEP_MS, [step.lead]);
	expect(log.latest()?.trace).toBeNull();
	for (let i = 3; i <= 4000; i++) log.tick(i * STEP_MS, [step.lead]);
	expect(log.history()).toHaveLength(3600);
	expect(log.history()[0]?.ms).toBe(401 * STEP_MS);
	log.tick(4001 * STEP_MS, [other]);
	expect(log.id()).toBe(7);
	log.select(8);
	expect(log.history()).toHaveLength(0);
	log.tick(4002 * STEP_MS, [other]);
	expect(log.latest()?.id).toBe(8);
	log.tick(0, [pod]);
	expect(log.history().map((f) => f.id)).toEqual([7]);
});
