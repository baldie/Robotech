// The Invid Scout's poses for the viewer (#4054, ../poseTape): each begins on its rounds
// and is let go again, so how it gets into a pose and out of it are seen too.
import { BLEED } from '../../../core/earth/bleed';
import { SCOUT, type Scout } from '../../../core/earth/scout';
import { FLY } from '../../../core/earth/scoutFly';
import { CURIOUS_CLIPS } from './scoutCurious';
import { aware, before, left, part, type PoseCaste, type PoseClip } from '../poseTape';

const { rounds, search, chase } = SCOUT.speed;
/** It is on its rounds this long before anything happens (ms). */
const LEAD = 700;
/** At a stand from `from` on for `ms`, else at `speed`. */
const stops = (from: number, ms: number, speed: number) => (t: number) =>
	t >= from && t < from + ms ? 0 : speed;
/** What it is after stands this far off (m). */
const OFF = 12;
const hunting = (s: Scout) => aware(s, 'spotted', before(s, OFF), true);

const { raiseMs, swipeMs, restMs } = SCOUT.claw;
const blow = (ms: number): Scout['claw'] => {
	const at = part(ms, [
		['lead', LEAD],
		['raise', raiseMs],
		['swipe', swipeMs],
		['rest', restMs],
		['done', 400]
	]);
	return at.name === 'lead' || at.name === 'done' ? null : { phase: at.name, ms: at.ms };
};

/** It comes down from here (m), its legs under it over the last of the way. */
const HIGH = 9;
const DOWN_MS = (HIGH / FLY.sink) * 1000;
const falls = (ms: number) => Math.max(0, HIGH - (FLY.sink * ms) / 1000);
const lands: PoseClip = {
	word: 'land',
	label: 'comes down out of the air',
	ms: DOWN_MS + FLY.outMs + 900,
	high: falls,
	speed: (ms) => (ms < DOWN_MS ? 2.5 : ms < DOWN_MS + FLY.outMs ? 0 : rounds),
	put(s, ms) {
		const { name, ms: into } = part(ms, [
			['air', DOWN_MS],
			['out', FLY.outMs],
			['down', 900]
		]);
		if (name === 'down') return s;
		const air = name === 'air';
		return {
			...s,
			flight: {
				phase: name,
				ms: into,
				to: { x: s.position.x, z: s.position.z },
				vy: air ? -FLY.sink : 0,
				legs: air ? Math.min(1, falls(ms) / FLY.feet) : 0
			}
		};
	}
};

export const SCOUT_CASTE: PoseCaste = {
	word: 'scout',
	label: 'Scout',
	high: SCOUT.size.y,
	apart: 4.5,
	make: (s) => s,
	clips: [
		{ word: 'patrol', label: 'on its rounds', ms: 3000, speed: () => rounds, put: (s) => s },
		{
			word: 'notice',
			label: 'notices something',
			ms: 3400,
			speed: stops(LEAD, 1800, rounds),
			put: (s, ms) =>
				ms >= LEAD && ms < LEAD + 1800
					? { ...s, alert: { ...s.alert, sees: true, at: before(s, OFF) } }
					: s
		},
		{
			word: 'tend',
			label: 'tends a Flower of Life',
			ms: 5200,
			speed: stops(LEAD, 3600, rounds),
			put: (s, ms) =>
				ms >= LEAD && ms < LEAD + 3600 ? { ...s, mind: { ...s.mind, tends: true } } : s
		},
		{
			word: 'search',
			label: 'searches',
			ms: 4600,
			// It goes a way, stands and looks about, and goes on.
			speed: (ms) => (ms < LEAD ? rounds : ms > 2000 && ms < 3400 ? 0 : search),
			put: (s, ms) => (ms < LEAD ? s : aware(s, 'heard', before(s, OFF)))
		},
		{
			word: 'chase',
			label: 'comes for you',
			ms: 3000,
			speed: (ms) => (ms < LEAD ? rounds : chase),
			put: (s, ms) => (ms < LEAD ? s : hunting(s))
		},
		{
			word: 'windup',
			label: 'claw up, down, and back',
			ms: LEAD + raiseMs + swipeMs + restMs + 400,
			put: (s, ms) => ({ ...hunting(s), claw: blow(ms) }),
			quarry: (s) => before(s, SCOUT.stand)
		},
		{
			word: 'flinch',
			label: 'is hit',
			ms: 1800,
			put: (s, ms) => (ms < LEAD ? s : left(s, 4 / 6))
		},
		{
			word: 'limp',
			label: 'badly hurt, limps',
			ms: 3400,
			speed: () => rounds * BLEED.limp,
			put: (s) => ({ ...left(s, 1 / 2), bleed: { left: 3, restMs: 0 } })
		},
		{
			word: 'down',
			label: 'is brought down',
			ms: 2600,
			speed: (ms) => (ms < LEAD ? rounds : 0),
			put: (s, ms) => (ms < LEAD ? s : left(s, 0))
		},
		lands,
		...CURIOUS_CLIPS
	]
};
