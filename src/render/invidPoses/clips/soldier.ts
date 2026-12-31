// The Invid Soldier's poses for the viewer (#4054, ../poseTape). It has no pose of its own
// for noticing or searching in the game yet: it walks, stands, points and fires.
import { SOLDIER, type Pointing, type SoldierMind } from '../../../core/earth/soldier';
import type { Scout } from '../../../core/earth/scout';
import { STEP_MS } from '../../../core/loop';
import { mindedClips } from './minded';
import { before, beside, aware, left, part, type PoseCaste } from '../poseTape';

const LEAD = 600;
/** Whoever it has in sight stands this far off (m). */
const OFF = 13;
/** The place it sends them to in `orders` is this far round from straight ahead (radians). */
const SIDE = 0.5;
const EASE: SoldierMind = {
	point: null,
	restMs: 0,
	said: null,
	laser: null,
	duck: 0,
	search: null
};
const { raiseMs, dropMs } = SOLDIER.point;
const { aimMs, from, at } = SOLDIER.laser;
const FIRES = LEAD + aimMs;

const seen = (s: Scout) => aware(s, 'spotted', before(s, OFF), true);
const mind = (s: Scout, more: Partial<SoldierMind>): Scout => ({
	...s,
	soldier: { ...EASE, ...more }
});
const arm = (s: Scout, ms: number): Pointing | null => {
	const now = part(ms, [
		['lead', LEAD],
		['raise', raiseMs],
		['drop', dropMs],
		['done', 1200]
	]);
	return now.name === 'lead' || now.name === 'done'
		? null
		: { phase: now.name, ms: now.ms, at: before(s, OFF) };
};

export const SOLDIER_CASTE: PoseCaste = {
	word: 'soldier',
	label: 'Soldier',
	high: SOLDIER.size.y,
	apart: 2.4,
	make: (s) => ({
		...s,
		kind: 'soldier',
		health: { max: SOLDIER.health, left: SOLDIER.health },
		soldier: EASE
	}),
	clips: [
		{
			word: 'patrol',
			label: 'walks its rounds',
			ms: 3000,
			speed: () => SOLDIER.walk,
			put: (s) => s
		},
		{
			word: 'point',
			label: 'arm up: the call, then points',
			ms: LEAD + raiseMs + dropMs + 1200,
			speed: (ms) => (ms < LEAD / 2 ? SOLDIER.walk : 0),
			put: (s, ms) => mind(ms < LEAD ? s : seen(s), { point: arm(s, ms) }),
			quarry: (s) => before(s, OFF)
		},
		{
			word: 'windup',
			label: 'brings its laser up, and fires',
			ms: FIRES + 1200,
			put(s, ms) {
				const target = before(s, OFF, at);
				const laser =
					ms < LEAD
						? null
						: ms < FIRES
							? { phase: 'aim' as const, ms: ms - LEAD, at: target }
							: { phase: 'rest' as const, ms: ms - FIRES, at: target };
				return mind(seen(s), { laser });
			},
			beams: (s, ms) =>
				ms >= FIRES && ms < FIRES + STEP_MS
					? [{ from: before(s, 0, from), to: before(s, SOLDIER.laser.range, at) }]
					: [],
			quarry: (s) => before(s, OFF)
		},
		{
			word: 'flinch',
			label: 'is hit',
			ms: 1700,
			put: (s, ms) => (ms < LEAD ? s : left(s, 3 / 4))
		},
		{
			word: 'duck',
			label: 'goes through a narrow place',
			ms: 3000,
			speed: () => SOLDIER.walk * SOLDIER.indoors.slow,
			put(s, ms) {
				const { duckMs } = SOLDIER.indoors;
				const into = Math.min(1, Math.max(0, (ms - LEAD) / duckMs));
				const out = Math.min(1, Math.max(0, (ms - 2100) / duckMs));
				return mind(s, { duck: into - out });
			}
		},
		{
			word: 'down',
			label: 'is brought down',
			ms: 2800,
			put: (s, ms) => (ms < LEAD ? s : left(s, 0))
		},
		{
			word: 'orders',
			label: 'calls, then points at a place to its side',
			ms: LEAD + raiseMs + 1800,
			minds: true,
			put(s, ms) {
				const at = beside(s, OFF, SIDE);
				const point = arm(s, ms);
				const into = ms - LEAD - raiseMs;
				const said = into >= 0 ? { said: at, restMs: SOLDIER.point.restMs - into } : {};
				const known = ms < LEAD ? s : aware(s, 'heard', at);
				return mind(known, { point: point && { ...point, at }, ...said });
			},
			quarry: (s) => beside(s, OFF, SIDE)
		},
		...mindedClips((s) => mind(s, {}))
	]
};
