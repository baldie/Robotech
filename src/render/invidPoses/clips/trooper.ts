// The Invid Shock Trooper's poses for the viewer (#4054, ../poseTape).
//
// Its grab and throw (#4073) goes here as one more entry in `clips`: `put` gives its record
// what the rules will hold there, and `quarry` where whoever it has hold of is, in its claw
// or thrown, which the viewer draws as a post. The view it needs is the game's own.
import { discsFrom, DISCS, type Disc } from '../../../core/earth/invidDiscs';
import type { Scout } from '../../../core/earth/scout';
import { TROOPER, type TrooperMind } from '../../../core/earth/trooper';
import { STEP_MS } from '../../../core/loop';
import type { Vec3 } from '../../../core/math';
import { mindedClips } from './minded';
import { before, aware, left, part, type PoseCaste } from '../poseTape';

const LEAD = 600;
/** Whoever it has in sight stands this far off (m). */
const OFF = 20;
const UP: TrooperMind = {
	phase: 'up',
	ms: 0,
	sunk: 0,
	sunkBefore: 0,
	ridge: false,
	run: 0,
	spot: null,
	last: null,
	fled: null,
	restMs: TROOPER.burrow.upMs,
	fireRestMs: 0,
	farMs: 0,
	farLatch: false,
	gun: { heldMs: null, gone: 0 },
	target: null,
	bursts: 0,
	health: TROOPER.health
};
const mind = (s: Scout, more: Partial<TrooperMind>): Scout => ({
	...s,
	trooper: { ...UP, ms: s.mind.ms, ...more }
});

const { climbMs, swellMs } = TROOPER;
const { under } = TROOPER.sunk;
const sunkAt = (ms: number) => under * (1 - Math.min(1, Math.max(0, (ms - swellMs) / climbMs)));

/** Its guns come down on them, then the ball grows, then the pairs go. */
const PULLED = LEAD + 500;
const pairAt = (k: number) => PULLED + DISCS.warnMs + k * DISCS.gapMs;
const LAST = pairAt(DISCS.pairs - 1);
const gunAt = (ms: number): TrooperMind['gun'] =>
	ms < PULLED || ms >= LAST
		? { heldMs: null, gone: 0 }
		: {
				heldMs: ms - PULLED,
				gone: Array.from({ length: DISCS.pairs }, (_, k) => k).filter((k) => ms >= pairAt(k)).length
			};
const barrels = (s: Scout): readonly Vec3[] => {
	const { side, up, ahead } = TROOPER.barrels;
	const at = before(s, ahead, up);
	const [sin, cos] = [Math.sin(s.heading), Math.cos(s.heading)];
	return [-side, side].map((x) => ({ x: at.x + cos * x, y: at.y, z: at.z - sin * x }));
};
const discsAt = (s: Scout, ms: number): readonly Disc[] =>
	Array.from({ length: DISCS.pairs }, (_, k) => ms - pairAt(k)).flatMap((ageMs, k) =>
		ageMs >= 0 && (ageMs * DISCS.speed) / 1000 < DISCS.reach
			? discsFrom(`${s.id}:${k}`, barrels(s), before(s, OFF, TROOPER.at)).map((d) => ({
					...d,
					ageMs,
					beforeMs: Math.max(0, ageMs - STEP_MS)
				}))
			: []
	);

/** It comes down from here (m). */
const HIGH = 10;
const DOWN_MS = (HIGH / TROOPER.fly.sink) * 1000;
const falls = (ms: number) => Math.max(0, HIGH - (TROOPER.fly.sink * ms) / 1000);

export const TROOPER_CASTE: PoseCaste = {
	word: 'trooper',
	label: 'Shock Trooper',
	high: TROOPER.size.y,
	apart: 6,
	make: (s) => ({
		...s,
		kind: 'shockTrooper',
		health: { max: TROOPER.health, left: TROOPER.health },
		trooper: UP
	}),
	clips: [
		{
			word: 'patrol',
			label: 'walks its rounds, stands, looks about',
			ms: 4200,
			speed: (ms) => (ms < 2000 ? TROOPER.walk.rounds : 0),
			put: (s) => mind(s, {})
		},
		{
			word: 'chase',
			label: 'comes for you',
			ms: 3000,
			speed: (ms) => (ms < LEAD ? 0 : TROOPER.walk.chase),
			put: (s, ms) => mind(ms < LEAD ? s : aware(s, 'spotted', before(s, OFF), true), {})
		},
		{
			word: 'rise',
			label: 'climbs out of the ground',
			ms: swellMs + climbMs + 900,
			put: (s, ms) => {
				const now = part(ms, [
					['swell', swellMs],
					['climb', climbMs],
					['up', 900]
				]);
				return mind(s, {
					phase: now.name,
					ms: now.ms,
					sunk: sunkAt(ms),
					sunkBefore: sunkAt(ms - STEP_MS)
				});
			}
		},
		{
			word: 'windup',
			label: 'guns level, warns, and fires',
			ms: LAST + 1300,
			put: (s, ms) =>
				mind(ms < LEAD || ms > LAST + 400 ? s : aware(s, 'spotted', before(s, OFF), true), {
					gun: gunAt(ms),
					target: before(s, OFF, TROOPER.at)
				}),
			discs: discsAt,
			quarry: (s) => before(s, OFF)
		},
		{
			word: 'flinch',
			label: 'is hit',
			ms: 1700,
			put: (s, ms) => mind(ms < LEAD ? s : left(s, 3 / 4), {})
		},
		{
			word: 'land',
			label: 'comes down out of the air',
			ms: DOWN_MS + TROOPER.fly.outMs + 900,
			high: falls,
			speed: (ms) => (ms < DOWN_MS ? 3 : 0),
			put(s, ms) {
				const now = part(ms, [
					['air', DOWN_MS],
					['out', TROOPER.fly.outMs],
					['down', 900]
				]);
				if (now.name === 'down') return mind(s, {});
				const air = now.name === 'air';
				return {
					...mind(s, {}),
					flight: {
						phase: now.name,
						ms: now.ms,
						to: { x: s.position.x, z: s.position.z },
						vy: air ? -TROOPER.fly.sink : 0,
						legs: air ? Math.min(1, falls(ms) / 2.5) : 0
					}
				};
			}
		},
		{
			word: 'down',
			label: 'is brought down',
			ms: 3000,
			put: (s, ms) => mind(ms < LEAD ? s : left(s, 0), {})
		},
		...mindedClips((s) => mind(s, {}))
	]
};
