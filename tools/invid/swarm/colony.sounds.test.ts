// What the Invid show of something they noticed, heard (#4064), in the real Earth town.
import { describe, expect, it } from 'vitest';
import { REACTION_SOUNDS } from '../../../src/core/audio/invidReactions';
import { CUES } from '../../../src/core/earth/colony/cues';
import type { Run, RunStep } from '../../../src/core/run';
import { beginScene, playOn, SCENES, STREET } from './colony.curious';
import { earAt, hear, HEARD_SCENES, LISTENS, wavOf } from './colony.sounds';

const NEAR = earAt(LISTENS.x, LISTENS.z);
const play = (name: string, ticks?: number) => {
	const scene = HEARD_SCENES[name]!;
	const { rules, run } = beginScene(scene);
	return playOn(scene, run, rules, 0, ticks ?? scene.ticks);
};
const showsOf = (steps: readonly RunStep[]) =>
	steps.flatMap((s, t) => (s.invidCues ?? []).map((c) => `${t}:${c.id}:${c.what}`));
const heardOf = (steps: readonly RunStep[], ear = NEAR) =>
	hear(steps, ear, 'crab').flatMap(({ tick, plays }) => plays.map((p) => `${tick}:${p.sound}`));

/** `v`, and all in it, that can no longer be written to. */
function frozen<T>(v: T): T {
	if (typeof v !== 'object' || v === null || Object.isFrozen(v) || ArrayBuffer.isView(v)) return v;
	Object.freeze(v);
	for (const o of Object.values(v)) frozen(o);
	return v;
}

const repeat = play('repeat', 1300);
const crowd = play('crowd');

describe('a flash again and again', () => {
	it('is shown each time, and heard only when it is news', () => {
		const lost = showsOf(repeat).filter((s) => s.endsWith('lost'));
		expect(lost).toEqual(['126:1:lost', '326:1:lost', '526:1:lost', '1221:1:lost']);
		expect(heardOf(repeat)).toEqual(['126:lost', '1221:lost']);
	});

	it('is quieter from further off, and then nothing', () => {
		const [near, far] = [LISTENS.z, 40].map(
			(z) => hear(repeat, earAt(LISTENS.x, z), 'crab').find((h) => h.plays.length)!.plays[0]!.gain
		);
		expect(far).toBeLessThan(near! / 2);
		expect(heardOf(repeat, earAt(STREET.x, 200))).toEqual([]);
	});

	it('goes on from a snapshot with the same to show, and nothing said twice', () => {
		const scene = SCENES.repeat;
		const { rules } = beginScene(scene);
		const run = JSON.parse(JSON.stringify(repeat[59]!.run)) as Run;
		const after = playOn(scene, run, rules, 60, 300);
		expect(after[0]!.invidCues).toBeUndefined();
		expect(after.map((s) => s.invidCues)).toEqual(repeat.slice(60, 300).map((s) => s.invidCues));
	});
});

describe('sixteen at once', () => {
	it('all show it, and one is heard', () => {
		expect(showsOf(crowd).filter((s) => s.startsWith('5:'))).toHaveLength(16);
		expect(showsOf(crowd).filter((s) => s.endsWith('lost')).length).toBeGreaterThan(1);
		expect(heardOf(crowd)).toHaveLength(1);
	});
});

describe('listening', () => {
	it('writes to nothing it is handed, and the town goes the same way', () => {
		const scene = HEARD_SCENES['crowd']!;
		const { rules, run } = beginScene(scene);
		let at = run;
		const steps: RunStep[] = [];
		for (let t = 0; t < 140; t++) {
			steps.push(...playOn(scene, at, rules, t, t + 1));
			at = steps.at(-1)!.run;
			// Its Invid and what they said, held fast through the listening and the step after it.
			frozen([at.scouts, at.colony, steps.at(-1)!.invidCues]);
			hear(steps.slice(-1), NEAR, 'crab');
		}
		expect(JSON.stringify(at)).toBe(JSON.stringify(crowd[139]!.run));
	});

	it('puts no cue in the run, and none in a run that has no curiosity', () => {
		expect(JSON.stringify(crowd.at(-1)!.run)).not.toContain('invidCues');
		const { rules, run } = beginScene(SCENES.smoke, {});
		expect(showsOf(playOn(SCENES.smoke, run, rules, 0, 60))).toEqual([]);
	});

	it('makes a clip with something in it, and one of silence with no voice', () => {
		const loudest = (voice: 'crab' | null) => {
			const wav = wavOf(hear(repeat, NEAR, voice), 300, voice);
			return new Float32Array(wav.buffer, 44).reduce((m, y) => Math.max(m, Math.abs(y)), 0);
		};
		expect(loudest('crab')).toBeGreaterThan(0.01);
		expect(loudest(null)).toBe(0);
	});

	it('has a hook for all they show', () => {
		expect(Object.keys(REACTION_SOUNDS).sort()).toEqual([...CUES].sort());
	});
});
