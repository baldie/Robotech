import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { dither, PER_SECOND, WORST_SECOND } from './dither.checks';
import { netFromFile, type NetFile } from './net';
import file from './regult-mind.json';
import { createBody, move, REGULT, type RegultBody } from './regult';
import { mindWorld } from './world';
import { macrossCity } from '../city/levels';

const net = netFromFile(file as NetFile);

describe('the learned Regult does not twitch (#790)', () => {
	it('holds still on a mind that flips its turn motors every decision', () => {
		const layout = macrossCity(7);
		const world = mindWorld(layout);
		let b: RegultBody = createBody(0, REGULT.stand, 0, 0);
		for (let i = 0; i < 120; i++) b = move(b, world, STEP_MS).body;
		const yaw0 = b.yaw;
		const head0 = b.head;
		let wayYaw = 0;
		let reversals = 0;
		// A second of the dither: full left, full right, each held for a decision.
		for (let i = 0; i < 60; i++) {
			if (i % 6 === 0) {
				const s = (i / 6) % 2 === 0 ? 1 : -1;
				b = { ...b, motor: [s, s, -1, -1, -1], decideMs: REGULT.decideMs };
			}
			const was = b.yaw + b.head;
			b = move(b, world, STEP_MS).body;
			const d = b.yaw + b.head - was;
			const way = Math.abs(d) > 1e-6 ? Math.sign(d) : 0;
			if (way && wayYaw && way !== wayYaw) reversals++;
			if (way) wayYaw = way;
		}
		expect(reversals).toBe(0);
		expect(Math.abs(b.head - head0)).toBeLessThan(5 * (Math.PI / 180));
		expect(Math.abs(b.yaw - yaw0)).toBeLessThan(5 * (Math.PI / 180));
	});

	it('still turns and looks on a held command', () => {
		const world = mindWorld(macrossCity(7));
		let b: RegultBody = createBody(0, REGULT.stand, 0, 0);
		b = { ...b, motor: [1, 1, -1, -1, -1] };
		for (let i = 0; i < 30; i++) b = move(b, world, STEP_MS).body;
		// Half a second in, it turns at most of its full rate: it eases in, it does not refuse.
		const next = move(b, world, STEP_MS).body;
		const dt = STEP_MS / 1000;
		expect(next.head - b.head).toBeGreaterThan(REGULT.headTurn * dt * 0.75);
		expect(next.yaw - b.yaw).toBeGreaterThan(REGULT.bodyTurn * dt * 0.75);
		expect(next.head).toBeLessThan(REGULT.headLimit);
	});

	it('swings back no sooner than its joints allow, and then does', () => {
		const world = mindWorld(macrossCity(7));
		let b: RegultBody = { ...createBody(0, REGULT.stand, 0, 0), motor: [1, 1, -1, -1, -1] };
		let started = -1;
		let back = -1;
		let last = b.yaw + b.head;
		for (let ms = 0; ms < 2000; ms += STEP_MS) {
			// Full one way for a quarter second, then full the other way.
			if (ms >= 250) b = { ...b, motor: [-1, -1, -1, -1, -1] };
			b = move(b, world, STEP_MS).body;
			const d = b.yaw + b.head - last;
			last = b.yaw + b.head;
			if (d > 1e-9 && started < 0) started = ms;
			if (d < -1e-9 && back < 0) back = ms;
		}
		expect(started).toBeGreaterThanOrEqual(0);
		expect(back - started).toBeGreaterThanOrEqual(REGULT.turnHoldMs - STEP_MS);
		expect(back).toBeLessThan(1000);
	});

	it('hunting the Veritech in city 3, it never reverses faster than a believable rate', () => {
		const d = dither(3, 'veritech', 40, net);
		expect(d.mindShare).toBeGreaterThan(0.5);
		expect(d.worstSecond).toBeLessThanOrEqual(WORST_SECOND);
		expect(d.perSecond).toBeLessThan(PER_SECOND);
	});
});
