import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import { cityLayout } from '../city/layout';
import { createHealth } from '../combat/damage';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry } from '../guide/roam';
import { STEP_MS } from '../loop';
import { lookRotation } from '../mission/sequencer';
import { learnedEnabled } from './enabled';
import { createLearned, loadRegultMind } from './learned';
import { createNet, decodeWeights, encodeWeights, runNet, weightCount } from './net';
import file from './regult-mind.json';
import {
	createBody,
	createScratch,
	decide,
	feetOf,
	look,
	move,
	REGULT,
	SHAPE,
	type Actor,
	type RegultBody
} from './regult';
import { castLevel, clearLine, groundAt, mindWorld } from './world';

const layout = cityLayout(7);
const world = mindWorld(layout);
/** A street corner well inside the city, and a level step there. */
const corner = { x: world.xs[3]!, z: world.zs[3]! };
const hold = (b: RegultBody, motor: number[]): RegultBody => ({ ...b, motor, decideMs: 1e9 });
/** Standing still, it settles onto what is under it. */
const settle = (b: RegultBody, steps = 400) => {
	b = hold(b, [0, 0, -1, -1, -1]);
	for (let i = 0; i < steps; i++) b = move(b, world, STEP_MS).body;
	return b;
};

describe('the net (#627)', () => {
	it('counts its weights, and stays inside -1..1 whatever it is fed', () => {
		const shape = { inputs: 3, hidden: 4, outputs: 2 };
		expect(weightCount(shape)).toBe(3 * 4 + 4 + 2 * 4 + 2);
		const net = createNet(
			shape,
			new Float32Array(weightCount(shape)).map((_, i) => (i % 7) - 3)
		);
		const out = runNet(net, [100, -100, 5], new Float32Array(2));
		for (const o of out) expect(Math.abs(o)).toBeLessThanOrEqual(1);
	});

	it('round-trips its weights through the asset encoding', () => {
		const w = new Float32Array([0, 1.5, -2.25, 1e-3, 123.456]);
		expect(Array.from(decodeWeights(encodeWeights(w)))).toEqual(Array.from(w));
	});

	it('ships a mind the body fits, small', async () => {
		expect(file.shape).toEqual(SHAPE);
		const net = await loadRegultMind();
		expect(net.weights.length).toBe(weightCount(SHAPE));
		expect(net.weights.every(Number.isFinite)).toBe(true);
		expect(JSON.stringify(file).length).toBeLessThan(64 * 1024);
	});
});

describe('the world its senses read (#627)', () => {
	it('stops a level ray at a building and lets a line over the roofs through', () => {
		const s = world.solids.find((p) => p.y0 === 0 && p.y1 > 30)!;
		const z = (s.z0 + s.z1) / 2;
		const d = castLevel(world, s.x0 - 50, 10, z, 1, 0, 300);
		expect(d).toBeCloseTo(50, 3);
		expect(clearLine(world, s.x0 - 50, 10, z, s.x1 + 50, 10, z)).toBe(false);
		expect(clearLine(world, s.x0 - 50, s.y1 + 5, z, s.x1 + 50, s.y1 + 5, z)).toBe(true);
	});

	it('stands it on a roof it is over, and on the street elsewhere', () => {
		const s = world.solids.find((p) => p.y0 === 0 && p.y1 > 20 && !p.slope)!;
		const x = (s.x0 + s.x1) / 2;
		const z = (s.z0 + s.z1) / 2;
		expect(groundAt(world, x, z, s.y1 + 2)).toBeGreaterThanOrEqual(s.y1);
		expect(groundAt(world, corner.x, corner.z, 10)).toBe(0);
	});
});

describe('the Regult body (#627)', () => {
	it('falls to the street and stands there', () => {
		const b = settle(createBody(corner.x, 80, corner.z, 0));
		expect(b.grounded).toBe(true);
		expect(feetOf(b)).toBeCloseTo(0, 5);
	});

	it('swings its pod far faster than it turns its legs', () => {
		let b = settle(createBody(corner.x, REGULT.stand, corner.z, 0));
		b = hold(b, [1, 1, -1, -1, -1]);
		for (let i = 0; i < 30; i++) b = move(b, world, STEP_MS).body;
		expect(Math.abs(b.head)).toBeGreaterThan(Math.abs(b.yaw) * 3);
		expect(Math.abs(b.head)).toBeLessThanOrEqual(REGULT.headLimit);
	});

	it('rises on its thrusters while its fuel lasts, then comes down', () => {
		let b = hold(settle(createBody(corner.x, REGULT.stand, corner.z, 0)), [0, 0, -1, 1, -1]);
		let top = 0;
		for (let i = 0; i < 600; i++) {
			b = move(b, world, STEP_MS).body;
			top = Math.max(top, feetOf(b));
		}
		expect(top).toBeGreaterThan(20);
		expect(top).toBeLessThan(80);
		expect(b.fuel).toBeLessThan(1);
	});

	it('cannot walk through a building', () => {
		const s = world.solids.find((p) => p.y0 === 0 && p.y1 > 40 && p.x1 - p.x0 > 30)!;
		const z = (s.z0 + s.z1) / 2;
		let b = settle(createBody(s.x0 - 30, REGULT.stand, z, Math.PI / 2));
		b = hold(b, [0, 0, 1, -1, -1]);
		for (let i = 0; i < 600; i++) b = move(b, world, STEP_MS).body;
		expect(b.x).toBeLessThan(s.x0);
	});

	it('sees the pilot in front with nothing between, and not behind it', () => {
		const b = settle(createBody(corner.x, REGULT.stand, corner.z, 0));
		const street = (dz: number): Actor => ({
			x: corner.x,
			y: 0,
			z: corner.z + dz,
			height: 1.8,
			radius: 1,
			category: 'pilot'
		});
		expect(look(b, world, [street(20)], []).saw?.category).toBe('pilot');
		expect(look(b, world, [street(-20)], []).saw).toBeNull();
	});

	it('holds its fire with nothing seen or heard, whatever the mind asks (#697)', () => {
		const fires = (b: RegultBody) => {
			let n = 0;
			b = hold(b, [0, 0, -1, -1, 1]);
			for (let i = 0; i < 120; i++) {
				const m = move(b, world, STEP_MS);
				b = m.body;
				if (m.fired) n++;
			}
			return n;
		};
		const b = settle(createBody(corner.x, REGULT.stand, corner.z, 0));
		expect(fires(b)).toBe(0);
		expect(fires({ ...b, heard: { x: 0, z: 0, age: 0, alarm: true } })).toBe(0);
		expect(fires({ ...b, seen: { x: 0, z: 0, age: REGULT.cueSeconds + 1 } })).toBe(0);
		expect(fires({ ...b, seen: { x: 0, z: 0, age: 0 } })).toBeGreaterThan(0);
		expect(fires({ ...b, heard: { x: 0, z: 0, age: 1, alarm: false } })).toBeGreaterThan(0);
	});

	it('hears the loudest sound, and remembers it fading', () => {
		const b = settle(createBody(corner.x, REGULT.stand, corner.z, 0));
		const scratch = createScratch();
		const net = createNet(SHAPE);
		const alarm = { x: corner.x + 100, y: 1, z: corner.z, reach: 450, kind: 'alarm' as const };
		const heard = decide(b, net, world, [], [alarm], 1, scratch).body;
		expect(heard.heard?.alarm).toBe(true);
		const later = decide({ ...heard, decideMs: 0 }, net, world, [], [], 1, scratch).body;
		expect(later.heard!.age).toBeGreaterThan(0);
	});
});

describe('learned enemies in the game (#627)', () => {
	it('is standard, and ?learned=off brings the rules back (#733)', () => {
		expect(learnedEnabled('')).toBe(true);
		expect(learnedEnabled('?learned=on')).toBe(true);
		expect(learnedEnabled('?learned=off')).toBe(false);
	});

	const proxies = cityProxies(layout);
	const roamW = roamWorld(layout, proxies);
	const at = { x: corner.x, y: 30, z: corner.z };
	const pod = (role: NonNullable<Lead['role']>, walker: boolean): Lead => ({
		travelled: 0,
		position: at,
		before: at,
		orientation: lookRotation({ x: 0, y: 0, z: 1 }),
		moving: true,
		health: createHealth('grunt'),
		role,
		...(walker ? { walker: { stand: REGULT.stand, grounded: false, stride: 0, hopMs: 0 } } : {})
	});
	const quarry: Quarry = {
		position: { x: corner.x + 60, y: 0, z: corner.z },
		afoot: true,
		forward: null
	};

	it('drives a Regult on its legs, and leaves every other foe to the rules', async () => {
		const learned = createLearned(await loadRegultMind(), layout, () => []);
		const rules = { ...roamRules(roamW), learned };
		const regult = startRoam(pod('tactical', true), rules);
		let step = stepRoam(regult, rules, quarry, STEP_MS);
		expect(step.lead.roam?.mind).toBeDefined();
		for (let i = 0; i < 240; i++) step = stepRoam(step.lead, rules, quarry, STEP_MS);
		expect(step.lead.position.y).toBeGreaterThanOrEqual(REGULT.stand - 1e-6);
		const glaug = startRoam(pod('officer', true), rules);
		expect(stepRoam(glaug, rules, quarry, STEP_MS).lead.roam?.mind).toBeUndefined();
		const flying = startRoam(pod('tactical', false), rules);
		expect(stepRoam(flying, rules, quarry, STEP_MS).lead.roam?.mind).toBeUndefined();
	});
});
