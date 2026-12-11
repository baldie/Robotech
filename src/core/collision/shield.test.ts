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
	holdShield,
	isStray,
	knockNose,
	lowerShield,
	oldShieldTuning,
	pickShieldRegen,
	refillStarts,
	watched,
	pickShield,
	raiseShield,
	restoreShield,
	shieldCapacity,
	shieldFraction,
	shieldLook,
	strikeShield,
	touchShield,
	type ShieldState
} from './shield';
import { dot, rotateVector } from '../math';

/**
 * The #190 look tests run on a shield that never drains, so they keep testing
 * the look alone; the drain has its own tests below.
 */
const tuning = { ...defaultShieldTuning, capacity: 1e9 };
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

const health = defaultShieldTuning;
const away = { x: 0, y: 0, z: 1 };

/** `n` hits of one each, `gap` ms apart from t = 0; returns the shield and every hit. */
function pelt(n: number, gap = 500, shield = createShield()) {
	const hits = [];
	for (let i = 0; i < n; i++) {
		const struck = strikeShield(
			shield,
			{ strength: 1, direction: away, damage: 1 },
			i * gap,
			health
		);
		shield = struck.shield;
		hits.push(struck.hit);
	}
	return { shield, hits, last: (n - 1) * gap };
}

describe('the shield as the playerâ€™s health (#227, #235 verdict B)', () => {
	it('starts full, and empties in five hits', () => {
		expect(health.capacity).toBe(5);
		expect(shieldFraction(createShield(), 0, health)).toBe(1);
		const { shield, hits, last } = pelt(5);
		expect(shieldFraction(shield, last, health)).toBe(0);
		// Every one of those five landed on a shield that was still up.
		expect(hits.every((hit) => !hit.down)).toBe(true);
	});

	it('lands the sixth hit hard: the shield is down', () => {
		const { hits } = pelt(6);
		expect(hits[5]!.down).toBe(true);
	});

	it('drains a graze by how hard it hits: a glancing scrape costs less than a head-on hit', () => {
		const soft = touchShield(createShield(), glancing, 0, health).shield;
		const loud = touchShield(createShield(), hard, 0, health).shield;
		expect(shieldFraction(soft, 0, health)).toBeGreaterThan(shieldFraction(loud, 0, health));
		expect(shieldFraction(loud, 0, health)).toBeCloseTo(1 - 1 / health.capacity, 9);
	});

	it('holds while hits keep coming, then refills 2.5 s after the last (#692)', () => {
		expect(health.regenDelayMs).toBe(2500);
		const { shield, last } = pelt(3);
		const after = shieldFraction(shield, last, health);
		expect(shieldFraction(shield, last + health.regenDelayMs, health)).toBe(after);
		expect(shieldFraction(shield, last + health.regenDelayMs + 200, health)).toBeGreaterThan(after);
		expect(shieldFraction(shield, last + health.regenDelayMs + health.regenMs, health)).toBe(1);
	});

	it('comes back up from empty, and a hit after that is soft again', () => {
		const { shield, last } = pelt(5);
		const back = last + health.regenDelayMs + health.regenMs;
		expect(shieldFraction(shield, back, health)).toBe(1);
		const struck = strikeShield(shield, { strength: 1, direction: away, damage: 1 }, back, health);
		expect(struck.hit.down).toBe(false);
	});

	it('a hit while down resets the wait: no refilling under fire', () => {
		const { shield, last } = pelt(7);
		expect(shieldFraction(shield, last + health.regenDelayMs - 1, health)).toBe(0);
	});

	it('does not flare a hit that lands with the shield down: the bubble is gone', () => {
		const { shield, last } = pelt(6);
		const look = shieldLook(shield, last, health);
		expect(look.flare).toBe(0);
		expect(look.shell).toBe(0);
	});

	it('fades with the charge, so the bubble shows how full it is', () => {
		const full = shieldLook(pelt(1).shield, 0, health);
		const low = pelt(4);
		// Compared at a steady frame of the flicker.
		const lowLook = shieldLook(low.shield, low.last, health);
		expect(lowLook.charge).toBeCloseTo(0.2, 9);
		expect(full.charge).toBeCloseTo(0.8, 9);
		expect(lowLook.shell).toBeLessThan(full.shell);
	});

	it('flickers when low, on twos, and holds steady when not', () => {
		const low = pelt(4).shield;
		const steady = pelt(1).shield;
		const shells = (shield: ShieldState) =>
			new Set(
				Array.from({ length: 12 }, (_, i) => {
					const at = 2000 + i * 41;
					// Same shield, same moment of contact: only the flicker can differ.
					return shieldLook({ ...shield, touchedAt: at }, at, health).shell.toFixed(6);
				})
			);
		expect(shells(low).size).toBeGreaterThan(1);
		expect(shells(steady).size).toBe(1);
	});

	it('scores the playerâ€™s shield for the enemy AI (#192): a fraction, and down at zero', () => {
		const { shield, last } = pelt(5);
		expect(shieldFraction(shield, last, health)).toBe(0);
		expect(shieldFraction(pelt(2).shield, 500, health)).toBeCloseTo(0.6, 9);
	});
});

describe('restoreShield: a shield pack (#443)', () => {
	it('puts hits back at once, never past full', () => {
		const { shield, last } = pelt(4);
		const packed = restoreShield(shield, 2, last, health);
		expect(shieldFraction(packed, last, health)).toBeCloseTo(0.6, 9);
		expect(shieldFraction(restoreShield(shield, 9, last, health), last, health)).toBe(1);
	});

	it('lets a refill already under way carry on from the new level, never twice', () => {
		const { shield, last } = pelt(4);
		const mid = last + health.regenDelayMs + 300;
		const before = shieldFraction(shield, mid, health);
		const packed = restoreShield(shield, 1, mid, health);
		expect(shieldFraction(packed, mid, health)).toBeCloseTo(before + 0.2, 9);
		const later = mid + 300;
		const plain = shieldFraction(shield, later, health);
		expect(shieldFraction(packed, later, health)).toBeCloseTo(Math.min(1, plain + 0.2), 9);
	});

	it('does not flare: a pack is not a hit', () => {
		const { shield, last } = pelt(4);
		const at = last + health.regenDelayMs + 300;
		expect(shieldLook(restoreShield(shield, 1, at, health), at, health).flare).toBe(0);
	});
});

describe('knockNose: a hit with the shield down knocks the nose', () => {
	const level = { x: 0, y: 0, z: 0, w: 1 };
	const forward = (q: typeof level) => rotateVector(q, { x: 0, y: 0, z: 1 });

	it('swings the nose away from the hit by the angle', () => {
		// Hit from the right (+x): the nose turns toward -x.
		const knocked = knockNose(level, { x: 1, y: 0, z: 0 }, (8 * Math.PI) / 180);
		const f = forward(knocked);
		expect(f.x).toBeLessThan(0);
		expect(Math.acos(dot(f, { x: 0, y: 0, z: 1 }))).toBeCloseTo((8 * Math.PI) / 180, 6);
	});

	it('pulls the nose up from a hit dead ahead, as the graze does', () => {
		const f = forward(knockNose(level, { x: 0, y: 0, z: 1 }, 0.1));
		expect(f.y).toBeGreaterThan(0);
	});

	it('leaves a craft alone for an angle of nothing', () => {
		expect(knockNose(level, { x: 1, y: 0, z: 0 }, 0)).toEqual(level);
	});
});

describe('pickShield', () => {
	it('is on by default and off only with ?shield=off', () => {
		expect(pickShield('')).toBe(true);
		expect(pickShield('?shield=on')).toBe(true);
		expect(pickShield('?shield=smooth')).toBe(true);
		expect(pickShield('?shield=off')).toBe(false);
		expect(pickShield('?intro=0&shield=OFF')).toBe(false);
	});
});

describe('raiseShield: protoculture (#444)', () => {
	it('starts at the tuning capacity, and a tick holds one more full hit, filled', () => {
		expect(shieldCapacity(createShield(), health)).toBe(health.capacity);
		const { shield, last } = pelt(2);
		const raised = raiseShield(shield, 1, last, health);
		expect(shieldCapacity(raised, health)).toBe(health.capacity + 1);
		// Two hits down of six: the new tick came filled, the old ones did not refill.
		expect(shieldFraction(raised, last, health)).toBeCloseTo(4 / 6, 9);
	});

	it('takes one more full hit to bring down', () => {
		const raised = raiseShield(createShield(), 1, 0, health);
		const five = pelt(5, 500, raised);
		expect(five.hits.some((h) => h.down)).toBe(false);
		expect(shieldFraction(five.shield, five.last, health)).toBeCloseTo(1 / 6, 9);
		const six = pelt(7, 500, raised);
		expect(six.hits.at(-1)!.down).toBe(true);
	});

	it('refills to the raised capacity, in the same time from empty', () => {
		const raised = raiseShield(createShield(), 2, 0, health);
		const { shield, last } = pelt(7, 100, raised);
		const after = last + health.regenDelayMs + health.regenMs;
		expect(shieldFraction(shield, after - 1, health)).toBeLessThan(1);
		expect(shieldFraction(shield, after, health)).toBe(1);
	});

	it('a refill under way carries on from where it was', () => {
		const { shield, last } = pelt(4);
		const mid = last + health.regenDelayMs + health.regenMs / 4;
		const before = (1 - shieldFraction(shield, mid, health)) * health.capacity;
		const raised = raiseShield(shield, 1, mid, health);
		expect((1 - shieldFraction(raised, mid, health)) * 6).toBeCloseTo(before, 9);
	});
});

describe("lowerShield: Minmei's cassette put on (#450)", () => {
	it('takes back the tick protoculture gave, never below the base, what was drained still drained', () => {
		const raised = raiseShield(createShield(), 1, 0, health);
		const { shield, last } = pelt(2, 500, raised);
		const lowered = lowerShield(shield, 1, last, health);
		expect(shieldCapacity(lowered, health)).toBe(health.capacity);
		// Two hits down of five.
		expect(shieldFraction(lowered, last, health)).toBeCloseTo(3 / 5, 9);
		// At the base it goes no lower.
		expect(lowerShield(createShield(), 1, 0, health)).toEqual(createShield());
	});
});

describe('out of the fight, the shield comes back (#692)', () => {
	const calm = health.calm!;
	/** A pulse round (DEATH.roundDamage) from `range` metres off. */
	const round = (range: number) => ({ strength: 0.5, direction: away, damage: 0.35, range });
	/** Drains `n` full hits at t = 0. */
	const drained = (n: number) => pelt(n, 0).shield;

	it('ships the new rule; ?shieldregen=old is the kill switch back to #235', () => {
		expect(pickShieldRegen('')).toBe('calm');
		expect(pickShieldRegen('?shieldregen=old')).toBe('old');
		expect(pickShieldRegen('?shieldregen=OLD ')).toBe('old');
		expect(pickShieldRegen('?shieldregen=on')).toBe('calm');
		expect(health.calm).not.toBeNull();
		expect(oldShieldTuning.calm).toBeNull();
		expect(oldShieldTuning.regenDelayMs).toBe(3000);
		expect(oldShieldTuning.regenMs).toBe(1500);
	});

	it('fills visibly: a tick back about every 0.8 s, full from empty in 4 s', () => {
		expect(health.regenMs).toBe(4000);
		const shield = drained(5);
		const start = health.regenDelayMs;
		expect(shieldFraction(shield, start + 800, health)).toBeCloseTo(0.2, 9);
		expect(shieldFraction(shield, start + 2000, health)).toBeCloseTo(0.5, 9);
		expect(shieldFraction(shield, start + 4000, health)).toBe(1);
	});

	it('calls one stray round from afar a stray; a close one, a heavy one or a graze is the fight', () => {
		expect(isStray(round(calm.strayRange + 50), health)).toBe(true);
		expect(isStray(round(calm.strayRange - 50), health)).toBe(false);
		expect(isStray({ ...round(600), damage: 1 }, health)).toBe(false);
		// A graze or a backblast gives no range: it is close.
		expect(isStray({ strength: 1, direction: away, damage: 0.35 }, health)).toBe(false);
		// The old rule has no strays.
		expect(isStray(round(600), oldShieldTuning)).toBe(false);
	});

	it('does not let a stray round from afar hold the refill off', () => {
		let shield = drained(3);
		// A stray every second, from t = 1 s: under #235 it would never come back.
		for (let at = 1000; at <= 6000; at += 1000)
			shield = strikeShield(shield, round(400), at, health).shield;
		// It still drained: each round costs its 0.35.
		expect(shield.spent).toBeGreaterThan(0);
		// And refilled between them, from 2.5 s on: full by 10 s, 4 s after the last round.
		expect(shieldFraction(shield, 10000, health)).toBe(1);
		const old = (() => {
			let s = pelt(3, 0).shield;
			for (let at = 1000; at <= 6000; at += 1000)
				s = strikeShield(s, round(400), at, oldShieldTuning).shield;
			return s;
		})();
		expect(shieldFraction(old, 6000 + oldShieldTuning.regenDelayMs, oldShieldTuning)).toBeLessThan(
			0.4
		);
	});

	it('carries a refill under way on from the level a stray leaves, never resetting the wait', () => {
		const shield = drained(5);
		const mid = health.regenDelayMs + 2000;
		const before = shieldFraction(shield, mid, health);
		const struck = strikeShield(shield, round(400), mid, health).shield;
		expect(shieldFraction(struck, mid, health)).toBeCloseTo(before - 0.35 / 5, 9);
		// Still refilling at the same rate: 100 ms later it has climbed.
		expect(shieldFraction(struck, mid + 100, health)).toBeGreaterThan(
			shieldFraction(struck, mid, health)
		);
	});

	it('a close round restarts the wait: staying under fire stays dangerous', () => {
		const shield = drained(2);
		const struck = strikeShield(shield, round(60), 3000, health).shield;
		expect(shieldFraction(struck, 3000 + health.regenDelayMs, health)).toBeCloseTo(
			shieldFraction(struck, 3000, health),
			9
		);
		expect(shieldFraction(struck, 3000 + health.regenDelayMs + 400, health)).toBeGreaterThan(
			shieldFraction(struck, 3000, health)
		);
	});

	it('holds the refill while a foe watches, then comes back 2.5 s after the line breaks', () => {
		let shield = drained(4);
		// Watched from 0 to 5 s, every look.
		for (let at = 0; at <= 5000; at += calm.lookMs) shield = holdShield(shield, at, health);
		expect(shieldFraction(shield, 5000 + health.regenDelayMs, health)).toBeCloseTo(0.2, 9);
		expect(shieldFraction(shield, 5000 + health.regenDelayMs + 800, health)).toBeCloseTo(0.4, 9);
	});

	it('keeps what refilled when a foe finds the player mid-refill', () => {
		const shield = drained(5);
		const mid = health.regenDelayMs + 1600;
		const level = shieldFraction(shield, mid, health);
		const held = holdShield(shield, mid, health);
		expect(shieldFraction(held, mid, health)).toBeCloseTo(level, 9);
		expect(shieldFraction(held, mid + health.regenDelayMs - 1, health)).toBeCloseTo(level, 9);
		expect(holdShield(held, mid, health)).toBe(held);
	});

	it('cues the refill once, on the step it starts, and only with something to refill', () => {
		const shield = drained(2);
		const start = health.regenDelayMs;
		expect(refillStarts(shield, start - STEP_MS, start, health)).toBe(true);
		expect(refillStarts(shield, start, start + STEP_MS, health)).toBe(false);
		expect(refillStarts(shield, start - 2 * STEP_MS, start - STEP_MS, health)).toBe(false);
		expect(refillStarts(createShield(), start - STEP_MS, start, health)).toBe(false);
		// Held by a foe, it waits: no cue until the line breaks.
		const held = holdShield(shield, start - 100, health);
		expect(refillStarts(held, start - STEP_MS, start, health)).toBe(false);
	});

	describe('a foe watching', () => {
		const at = { x: 0, y: 0, z: 0 };
		const open = () => true;
		const walled = () => false;
		const near = { position: { x: 0, y: 0, z: calm.watchRange - 10 } };
		const far = { position: { x: 0, y: 0, z: calm.watchRange + 10 } };

		it('holds it with a clear line inside the watch range', () => {
			expect(watched(at, [near], open, calm)).toBe(true);
		});

		it('lets go behind a building, beyond the range, with no foe, or in cover', () => {
			expect(watched(at, [near], walled, calm)).toBe(false);
			expect(watched(at, [far], open, calm)).toBe(false);
			expect(watched(at, [null], open, calm)).toBe(false);
			expect(watched(at, [], open, calm)).toBe(false);
			// #689's crouch, or any cover: the hook.
			expect(watched(at, [near], open, calm, true)).toBe(false);
		});

		it('looks along a line only for a foe in range: the city raycast is not free', () => {
			let looks = 0;
			watched(at, [far, far], () => (looks++, true), calm);
			expect(looks).toBe(0);
		});
	});
});
