// A Scout with something on its mind (#4061, ../../city/scoutMien): records as core's attention
// (#4059) leaves them, shown by core's own `expressionOf`. The mood is never named here.
import type { Attention, Doing, Focus, Where } from '../../../core/earth/colony/attention';
import { CURIOUS } from '../../../core/earth/colony/curiosity';
import { BLEED } from '../../../core/earth/bleed';
import { SCOUT, type Scout } from '../../../core/earth/scout';
import { STEP_MS } from '../../../core/loop';
import { aware, before, left, part, type PoseClip } from '../poseTape';

const { rounds } = SCOUT.speed;
const LEAD = 700;
/** It lies this far round to one side as it begins, and it turns to it as fast as core has it turn. */
const ROUND = 0.9;
const TURN_MS = (ROUND / SCOUT.turn) * 1000;
const tick = (ms: number) => Math.round(ms / STEP_MS);
const TICK = STEP_MS;

/** Something `far` off, `round` from the way `s` faces. */
const patch = (s: Scout, far: number, round = 0): Where => ({
	kind: 'patch',
	x: s.position.x + Math.sin(s.heading + round) * far,
	z: s.position.z + Math.cos(s.heading + round) * far,
	radius: 2
});
/** How far round there is still to turn, `ms` in, from `from` on. */
const leftToTurn = (ms: number, from = LEAD) =>
	ROUND * (1 - Math.min(1, Math.max(0, ms - from) / TURN_MS));
const turns = (ms: number) => (ms >= LEAD && ms < LEAD + TURN_MS ? SCOUT.turn : 0);

const focusOn = (where: Where, ms: number, more: Partial<Focus> = {}): Focus => ({
	...{ family: 'seen', where, salience: 0.5, novel: 1 },
	...{ onset: tick(LEAD), since: tick(LEAD), last: tick(ms), asked: 1, tried: [] },
	...more
});
const minds = (s: Scout, attention: Partial<Attention>): Scout => ({
	...s,
	attention: { known: [], ...attention }
});
/** It stands and looks. */
const LOOK: Doing = { does: 'glance', since: tick(LEAD) };

const GLANCE = CURIOUS.glance * TICK;
const WALK = 1100;
const STANDS = CURIOUS.stands * TICK;
/** A look, over to it, looked over, and off again; `then` what it does once it is there. */
const visit = (word: string, label: string, more: Partial<PoseClip> = {}): PoseClip => ({
	word,
	label,
	minded: true,
	ms: LEAD + GLANCE + WALK + STANDS + 1300,
	speed(ms) {
		const { name } = at(ms);
		return name === 'glance' || name === 'there' ? 0 : rounds;
	},
	turn: turns,
	put(s, ms) {
		const { name, ms: into } = at(ms);
		if (name === 'lead') return s;
		if (name === 'done')
			return minds(s, { ended: { how: 'done', at: tick(LEAD + GLANCE + WALK + STANDS) } });
		const far = name === 'glance' ? 11 : name === 'walk' ? 11 - (7 * into) / WALK : CURIOUS.off;
		const focus = focusOn(patch(s, far, leftToTurn(ms)), ms);
		const since = tick(LEAD + GLANCE);
		const to = before(s, far - CURIOUS.off);
		const doing: Doing =
			name === 'glance'
				? LOOK
				: name === 'walk'
					? { does: 'inspect', since, to }
					: { does: 'inspect', since, to, there: tick(LEAD + GLANCE + WALK) };
		return minds(s, { focus, doing });
	},
	...more
});
const at = (ms: number) =>
	part(ms, [
		['lead', LEAD],
		['glance', GLANCE],
		['walk', WALK],
		['there', STANDS],
		['done', 1300]
	]);

/** One thing held on its mind from `LEAD` for `long` ms, standing. */
const held = (
	word: string,
	label: string,
	long: number,
	mind: (s: Scout, ms: number) => Partial<Attention>,
	more: Partial<PoseClip> = {}
): PoseClip => ({
	word,
	label,
	minded: true,
	ms: LEAD + long + 1000,
	speed: (ms) => (ms >= LEAD && ms < LEAD + long ? 0 : rounds),
	put: (s, ms) => (ms < LEAD || ms >= LEAD + long ? s : minds(s, mind(s, ms))),
	...more
});

const { raiseMs, swipeMs, restMs } = SCOUT.claw;
/** Curious this long before it sees its quarry, and that long before its claw goes up, ms. */
const BEFORE = 900;
const SEES = 250;

export const CURIOUS_CLIPS: readonly PoseClip[] = [
	{
		word: 'idle',
		label: 'stops on its rounds, nothing on its mind',
		minded: true,
		ms: LEAD + SCOUT.dwellMs.rounds + 1000,
		speed: (ms) => (ms >= LEAD && ms < LEAD + SCOUT.dwellMs.rounds ? 0 : rounds),
		put: (s, ms) => {
			const into = ms - LEAD;
			const dwellMs = into >= 0 && into < SCOUT.dwellMs.rounds ? into : 0;
			return { ...s, mind: { ...s.mind, next: 1, dwellMs } };
		}
	},
	visit('curious', 'looks, goes to see, feels at it and goes on'),
	visit('blocked', 'the same, something solid before it as it gets there', {
		room: 1.95,
		quarry: (s, ms) => (at(ms).name === 'there' ? before(s, 2.1) : null)
	}),
	visit('curiousroof', 'the same, up on a flat roof', { high: () => 4 }),
	visit('curiouslimp', 'badly hurt, limps over to see', {
		speed: (ms) => (['glance', 'there'].includes(at(ms).name) ? 0 : rounds * BLEED.limp),
		put: (s, ms) => ({
			...visit('', '').put(s, ms),
			...{ health: left(s, 1 / 2).health, bleed: { left: 3, restMs: 0 } }
		})
	}),
	held('startle', 'something strong, close by', 1800, (s, ms) => ({
		focus: focusOn(patch(s, 9), ms, { salience: 0.9 }),
		doing: LOOK
	})),
	held(
		'wary',
		'draws off with its mind on it',
		1800,
		(s, ms) => ({
			focus: focusOn(patch(s, 12, 2.3), ms, { salience: 0.6 }),
			doing: { does: 'withdraw', since: tick(LEAD), to: before(s, 14) }
		}),
		{ speed: () => rounds }
	),
	held('torn', 'two things at once', 1500, (s, ms) => ({
		focus: focusOn(patch(s, 10, 0.5), ms),
		before: { where: patch(s, 10, -0.6), until: tick(LEAD) + 120 }
	})),
	held('lost', 'what it was after is gone', 1100, () => ({
		ended: { how: 'forgotten', at: tick(LEAD) }
	})),
	{
		word: 'curiousclaw',
		label: 'curious, then sees its quarry and strikes',
		minded: true,
		ms: LEAD + BEFORE + SEES + raiseMs + swipeMs + restMs + 400,
		speed: (ms) => (ms < LEAD ? rounds : 0),
		put(s, ms) {
			const { name, ms: into } = part(ms, [
				['lead', LEAD],
				['curious', BEFORE],
				['sees', SEES],
				['raise', raiseMs],
				['swipe', swipeMs],
				['rest', restMs],
				['done', 400]
			]);
			if (name === 'lead') return s;
			if (name === 'curious')
				return minds(s, { focus: focusOn(patch(s, 10, 0.4), ms), doing: LOOK });
			const on = aware(s, 'spotted', before(s, 12), true);
			return name === 'raise' || name === 'swipe' || name === 'rest'
				? { ...on, claw: { phase: name, ms: into } }
				: on;
		},
		quarry: (s, ms) => (ms < LEAD + BEFORE ? null : before(s, SCOUT.stand))
	}
];
