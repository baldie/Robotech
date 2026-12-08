import { describe, expect, it } from 'vitest';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning, type FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { createGraze, defaultGrazeTuning, type Contact } from './graze';
import { box } from './proxy';
import {
	createShield,
	defaultShieldTuning,
	hitStrength,
	pickShield,
	shieldLook,
	touchShield,
	type ShieldState
} from './shield';

const tuning = defaultShieldTuning;
const hard: Contact = {
	point: { x: 0, y: 0, z: 107 },
	normal: { x: 0, y: 0, z: -1 },
	impactSpeed: 300
};
const glancing: Contact = { ...hard, impactSpeed: 2 };

/** Touches the shield at each time in `times`, returning the times that triggered a hit. */
function triggers(times: readonly number[], contact = hard) {
	let shield = createShield();
	const hits: number[] = [];
	for (const at of times) {
		const touched = touchShield(shield, contact, at, tuning);
		shield = touched.shield;
		if (touched.hit) hits.push(at);
	}
	return { hits, shield };
}

describe('the graze shield (#190)', () => {
	it('is invisible and silent before anything is hit', () => {
		const look = shieldLook(createShield(), 0, tuning);
		expect(look.shell).toBe(0);
		expect(look.flare).toBe(0);
	});

	it('fires on the first graze, however light', () => {
		const touched = touchShield(createShield(), glancing, 1000, tuning);
		expect(touched.hit).not.toBeNull();
		expect(touched.hit!.strength).toBeGreaterThan(0);
	});

	it('points the hit at the hull: from the craft toward the contact, against the normal', () => {
		const touched = touchShield(createShield(), hard, 0, tuning);
		expect(touched.hit!.direction).toEqual({ x: 0, y: 0, z: 1 });
		expect(shieldLook(touched.shield, 0, tuning).direction).toEqual({ x: 0, y: 0, z: 1 });
	});

	it('retriggers through a continuous scrape, no faster than every 250 ms', () => {
		expect(tuning.debounceMs).toBe(250);
		const steps = Array.from({ length: 61 }, (_, i) => i * STEP_MS);
		const { hits } = triggers(steps);
		expect(hits[0]).toBe(0);
		expect(hits.length).toBeGreaterThan(2);
		for (let i = 1; i < hits.length; i++) {
			expect(hits[i]! - hits[i - 1]!).toBeGreaterThanOrEqual(250 - 1e-6);
			// Alive: the next one comes on the first step the debounce allows.
			expect(hits[i]! - hits[i - 1]!).toBeLessThan(250 + STEP_MS);
		}
	});

	it('debounces a fresh graze that follows the last one too closely', () => {
		expect(triggers([0, 100]).hits).toEqual([0]);
		expect(triggers([0, 260]).hits).toEqual([0, 260]);
	});

	it('flares hard hits brighter than glancing ones', () => {
		expect(hitStrength(300)).toBeGreaterThan(hitStrength(2));
		expect(hitStrength(0)).toBeGreaterThan(0);
		expect(hitStrength(1e6)).toBeLessThanOrEqual(1);
		const soft = shieldLook(touchShield(createShield(), glancing, 0, tuning).shield, 0, tuning);
		const loud = shieldLook(touchShield(createShield(), hard, 0, tuning).shield, 0, tuning);
		expect(loud.flare).toBeGreaterThan(soft.flare);
		expect(loud.shell).toBeGreaterThan(soft.shell);
	});

	it('flares at the contact brighter than the shell around it', () => {
		const look = shieldLook(touchShield(createShield(), hard, 0, tuning).shield, 0, tuning);
		expect(look.flare).toBeGreaterThan(look.shell);
		expect(look.shell).toBeGreaterThan(0);
	});

	it('stays faintly visible between retriggers while in contact: one contact, not a strobe', () => {
		let shield: ShieldState = createShield();
		let dimmest = Infinity;
		for (let at = 0; at <= 1000; at += STEP_MS) {
			shield = touchShield(shield, hard, at, tuning).shield;
			dimmest = Math.min(dimmest, shieldLook(shield, at, tuning).shell);
		}
		expect(dimmest).toBeGreaterThanOrEqual(tuning.hold * 0.99);
		expect(dimmest).toBeGreaterThan(0);
	});

	it('pulses brighter at the contact on each retrigger', () => {
		let shield: ShieldState = createShield();
		const flare: number[] = [];
		for (let at = 0; at <= 600; at += STEP_MS) {
			shield = touchShield(shield, hard, at, tuning).shield;
			flare.push(shieldLook(shield, at, tuning).flare);
		}
		const before = flare[Math.floor(250 / STEP_MS) - 1]!;
		const at = flare[Math.ceil(250 / STEP_MS)]!;
		expect(at).toBeGreaterThan(before);
	});

	it('fades out shortly after contact ends', () => {
		const { shield } = triggers([0, STEP_MS, 2 * STEP_MS]);
		const end = 2 * STEP_MS;
		const soon = shieldLook(shield, end + tuning.graceMs + tuning.fadeMs / 2, tuning);
		expect(soon.shell).toBeGreaterThan(0);
		const gone = shieldLook(shield, end + tuning.graceMs + tuning.fadeMs + tuning.flareMs, tuning);
		expect(gone.shell).toBe(0);
		expect(gone.flare).toBe(0);
		// Fading, not cut: it gets dimmer as it goes.
		const a = shieldLook(shield, end + tuning.graceMs + 50, tuning).shell;
		const b = shieldLook(shield, end + tuning.graceMs + 150, tuning).shell;
		expect(b).toBeLessThan(a);
	});

	it('rides out a step or two without contact mid-scrape', () => {
		let shield = triggers([0]).shield;
		shield = touchShield(shield, hard, 3 * STEP_MS, tuning).shield;
		expect(shieldLook(shield, 2 * STEP_MS, tuning).shell).toBeGreaterThanOrEqual(
			tuning.hold * 0.99
		);
	});

	it('follows the real graze: a long scrape along a wall reads as one contact', () => {
		const wall = box({ x: 0, y: 0, z: 100 }, { x: 5000, y: 500, z: 5 });
		const collide = createGraze([wall], defaultGrazeTuning);
		const fly = createArcadeModel(defaultTuning);
		const boost: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: true };
		// 20 degrees into the wall, at boost.
		const angle = (20 * Math.PI) / 180;
		let state: FlightState = {
			position: { x: 0, y: 0, z: 80 },
			orientation: { x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) },
			speed: defaultTuning.boostSpeed
		};
		let shield = createShield();
		const hits: number[] = [];
		const shells: number[] = [];
		const touched: number[] = [];
		for (let i = 0; i < 120; i++) {
			const at = i * STEP_MS;
			const moved = collide(state, fly(state, boost, STEP_MS), STEP_MS);
			state = moved.state;
			if (moved.contact) {
				touched.push(i);
				const touch = touchShield(shield, moved.contact, at, tuning);
				shield = touch.shield;
				if (touch.hit) hits.push(at);
			}
			shells.push(shieldLook(shield, at, tuning).shell);
		}
		expect(hits.length).toBeGreaterThanOrEqual(1);
		// From the first touch to the last, the shell never goes out.
		const dimmest = Math.min(...shells.slice(touched[0], touched.at(-1)! + 1));
		for (let i = 1; i < hits.length; i++)
			expect(hits[i]! - hits[i - 1]!).toBeGreaterThanOrEqual(250 - 1e-6);
		expect(dimmest).toBeGreaterThan(0);
	});
});

describe('pickShield', () => {
	it('is the banded shell by default, smooth with ?shield=smooth, none with ?shield=off', () => {
		expect(pickShield('')).toBe('banded');
		expect(pickShield('?shield=on')).toBe('banded');
		expect(pickShield('?shield=smooth')).toBe('smooth');
		expect(pickShield('?shield=off')).toBeNull();
		expect(pickShield('?intro=0&shield=OFF')).toBeNull();
	});
});
