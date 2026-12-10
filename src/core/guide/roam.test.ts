import { describe, expect, it } from 'vitest';
import { CITY_ACTIONS, CITY_BEHAVIOUR } from '../ai/behaviour';
import { cityProxies } from '../city/biome';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Lead } from './lead';
import { deadlyRoam, DEATH, fireKillsPilot, fireOnMachine } from '../death/death';
import { ALERT } from './alert';
import {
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
import { cityLayout } from '../city/city.fixtures';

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

/** A Veritech far off, not aiming: nothing to fear or hunt. */
const far: Quarry = {
	position: { x: -1100, y: 50, z: -650 },
	afoot: false,
	forward: { x: 0, y: 1, z: 0 }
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

	it('shoots up buildings in bursts with pauses, and the cannon once a spell', () => {
		const run = fly(startRoam(lead(onBoulevard), rules), () => far, 90);
		expect(run.actions).toContain('havoc');
		const pulses = run.shots.filter((s) => s.shot.kind === 'pulse');
		expect(pulses.length).toBeGreaterThan(30);
		// Every round lands on a building's wall: on a box of the building it chose.
		for (const { shot } of pulses) {
			expect(shot.lands).toBe('world');
			const inside = world.buildings.some(
				(b) =>
					shot.to.x > b.lot.x0 - 2 &&
					shot.to.x < b.lot.x1 + 2 &&
					shot.to.z > b.lot.z0 - 2 &&
					shot.to.z < b.lot.z1 + 2
			);
			expect(inside).toBe(true);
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

	it('backs off from a Veritech close by and holds its fire', () => {
		const start = fly(startRoam(lead(onBoulevard), rules), () => far, 6).lead;
		const veritech: Quarry = {
			position: { x: start.position.x - 260, y: 40, z: boulevard },
			afoot: false,
			forward: { x: 1, y: 0, z: 0 }
		};
		const run = fly(start, () => veritech, 8);
		// On its guard within the decision's commitment, and from then on while it is close.
		expect(run.actions.slice(Math.round(1500 / STEP_MS)).every((a) => a === 'wary')).toBe(true);
		// Not a round while it is wary.
		const wary = run.shots.filter((s) => run.actions[Math.round(s.at / STEP_MS)] === 'wary');
		expect(wary).toEqual([]);
		const gap = (p: Vec3) => Math.hypot(p.x - veritech.position.x, p.z - veritech.position.z);
		expect(gap(run.lead.position)).toBeGreaterThan(gap(start.position) + 150);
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
