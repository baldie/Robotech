import { describe, expect, it } from 'vitest';
import { CUES, type InvidCue } from '../earth/colony/cues';
import { INVID_HEARD } from './invid';
import {
	hearReactions,
	missing,
	REACTIONS,
	REACTIONS_UNHEARD,
	REACTION_SOUNDS,
	type ReactionHearing
} from './invidReactions';

const EAR = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const lost = (id: number, z = 10, more: Partial<InvidCue> = {}): InvidCue => ({
	...{ id, kind: 'scout', what: 'lost', at: { x: 0, y: 0, z }, novel: 1 },
	...more
});
const hear = (was: ReactionHearing, ms: number, cues: InvidCue[], more: object = {}) =>
	hearReactions(was, ms, { cues, ...more }, EAR, 'crab');
const NEW = REACTIONS_UNHEARD;

describe('what is heard of what the Invid notice (#4064)', () => {
	it('is the one nearest of a crowd, whatever order they come in', () => {
		const crowd = Array.from({ length: 16 }, (_, k) => lost(k + 1, 40 - k));
		for (const cues of [crowd, [...crowd].reverse()])
			expect(hear(NEW, 0, cues).play).toEqual({ id: 16, what: 'lost', at: crowd[15]!.at });
	});

	it('is nothing from as far off as the sound carries, or with nobody to listen', () => {
		const { far } = INVID_HEARD.sounds.lost;
		expect(hear(NEW, 0, [lost(1, far - 1)]).play).not.toBeNull();
		expect(hear(NEW, 0, [lost(1, far)])).toMatchObject({ play: null, silent: [] });
		expect(hearReactions(NEW, 0, { cues: [lost(1)] }, null, 'crab').play).toBeNull();
	});

	it('leaves a rest after one, and a longer one for that same Invid', () => {
		const { state } = hear(NEW, 0, [lost(1)]);
		const { restMs, eachMs } = REACTIONS;
		expect(hear(state, restMs - 1, [lost(2)]).play).toBeNull();
		expect(hear(state, restMs, [lost(1), lost(2, 30)]).play?.id).toBe(2);
		expect(hear(state, eachMs - 1, [lost(1)]).play).toBeNull();
		expect(hear(state, eachMs, [lost(1)]).play?.id).toBe(1);
	});

	it('is only of what is new to it', () => {
		expect(hear(NEW, 0, [lost(1, 10, { novel: 0.78 })])).toMatchObject({ play: null, silent: [] });
	});

	it('gives way to one that is after you, now or just before', () => {
		const notice = { acts: [{ id: 2, what: 'notice', at: EAR.eye }] };
		for (const more of [notice, { warned: true }]) {
			const now = hear(NEW, 0, [lost(1)], more);
			expect(now.play).toBeNull();
			expect(hear(now.state, REACTIONS.yieldMs - 1, [lost(1)]).play).toBeNull();
			expect(hear(now.state, REACTIONS.yieldMs, [lost(1)]).play).not.toBeNull();
		}
	});

	it('starts over with a run whose clock does', () => {
		const { state } = hear(NEW, 90000, [lost(1)]);
		expect(hear(state, 10, [lost(1)]).play).not.toBeNull();
	});

	it('names the file every silent one waits for, and never keeps a real sound waiting for it', () => {
		const silent = CUES.filter((what) => !REACTION_SOUNDS[what]).map((what) =>
			lost(1, 10, { what })
		);
		const at0 = hear(NEW, 0, silent);
		expect(at0.play).toBeNull();
		expect(at0.silent.map(missing)).toEqual([
			...['earth_scout_startle', 'earth_scout_curious', 'earth_scout_wary', 'earth_scout_settle']
		]);
		expect(hear(at0.state, 16, [lost(1)]).play).not.toBeNull();
	});

	it("is all hooks with today's sounds, and for the bigger Invid in any voice", () => {
		const today = hearReactions(NEW, 0, { cues: [lost(1)] }, EAR, null);
		expect([today.play, today.silent.map(missing)]).toEqual([null, ['earth_scout_lost']]);
		const big = hear(NEW, 0, [lost(1, 10, { kind: 'royalCommand' })]);
		expect([big.play, big.silent.map(missing)]).toEqual([null, ['earth_battloid_lost']]);
	});
});
