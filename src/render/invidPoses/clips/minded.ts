// What any caste but a Scout shows of an order it gets and of what it notices (#4060), for the
// viewer (#4054, ../poseTape). Core turns the body of one that is called as well; here it
// stands still, so what is seen is the pose alone. A replay (`orders`) has both.
import { ORDERS, type Told } from '../../../core/earth/invidOrders';
import type { Scout } from '../../../core/earth/scout';
import { STEP_MS } from '../../../core/loop';
import { beside, part, type PoseClip } from '../poseTape';

const LEAD = 600;
/** Whoever calls is off to its left, and the place to its right (m, radians). */
const FAR = 20;
const SIDE = 0.8;
const CALL_MS = 1100;
const GO_MS = 1300;
const REST_MS = 900;

const told = (s: Scout, more: Partial<Told>): Scout => ({
	...s,
	told: { by: 999, rank: 2, phase: 'call', ms: 0, at: beside(s, FAR, -SIDE), leave: [], ...more }
});
const heeds = (s: Scout, ms: number, then: 'go' | 'lost'): Scout => {
	const long = then === 'go' ? GO_MS : ORDERS.lostMs;
	const now = part(ms, [
		['lead', LEAD],
		['call', CALL_MS],
		[then, long],
		['rest', REST_MS]
	]);
	if (now.name === 'lead' || now.name === 'rest') return s;
	const at = now.name === 'go' ? { at: beside(s, FAR, SIDE) } : {};
	return told(s, { phase: now.name, ms: now.ms, ...at });
};

/** `make`: one of that caste as it stands easy. */
export const noticeClips = (make: (s: Scout) => Scout): readonly PoseClip[] => {
	const minds = (word: string, label: string, salience: number): PoseClip => ({
		word,
		label,
		ms: 3200,
		minds: true,
		put(s, ms) {
			const since = Math.round(LEAD / STEP_MS);
			const tick = Math.round(ms / STEP_MS);
			if (tick < since || ms > 2300) return make(s);
			const { x, z } = beside(s, FAR, -SIDE);
			const where = { kind: 'patch', x, z, radius: 4 } as const;
			const focus = { family: 'seen', where, salience, novel: 1, asked: 0, tried: [] } as const;
			return make({
				...s,
				attention: { focus: { ...focus, onset: since, since, last: tick }, known: [] }
			});
		},
		quarry: (s) => beside(s, FAR, -SIDE)
	});
	return [
		minds('wonder', 'something to its left it cannot make out', 0.5),
		minds('start', 'something strong to its left, all at once', 0.9)
	];
};
export const mindedClips = (make: (s: Scout) => Scout): readonly PoseClip[] => [
	{
		word: 'heed',
		label: 'called from its left, then sent to its right',
		ms: LEAD + CALL_MS + GO_MS + REST_MS,
		minds: true,
		put: (s, ms) => heeds(make(s), ms, 'go'),
		quarry: (s) => beside(s, FAR, SIDE)
	},
	{
		word: 'lost',
		label: 'called, and its leader brought down',
		ms: LEAD + CALL_MS + ORDERS.lostMs + REST_MS,
		minds: true,
		put: (s, ms) => heeds(make(s), ms, 'lost')
	},
	...noticeClips(make)
];
