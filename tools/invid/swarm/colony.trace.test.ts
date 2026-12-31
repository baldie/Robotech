// The trace of a cue (#4062), from the town's own guns and mines to what an Invid did.
import { describe, expect, it } from 'vitest';
import type { Scout } from '../../../src/core/earth/scout';
import type { RunStep } from '../../../src/core/run';
import { beginScene, playOn, SCENES, STREET, type CuriousScene } from './colony.curious';
import type { Injected } from './colony.inject';
import { linesOf, recorder, ROOM } from './colony.trace';
import { judge, seedOf } from './colony.trace.cases';
import { holds, sameUnrecorded } from './colony.trace.checks';

const last = <T>(all: readonly T[]): T => all.at(-1)!;
const blast = judge('late-blast');

describe('a case, end to end (#4062)', () => {
	// All seven, in more towns, are in colony.trace.sweep.test.ts: the two not here wait for a hunt to be over.
	it.each(['hidden-shot', 'vanishing-bike', 'empty-trigger', 'loss'] as const)('%s', (name) => {
		holds(name, '5');
	});

	it('late-blast, and the same run with nobody recording', () => {
		sameUnrecorded('late-blast', '5', blast.steps);
		expect(blast.failures).toEqual([]);
	});

	it('is said to be wrong by its name, and how to play it again', () => {
		const id = 'late-blast@5';
		// Begun too late to have it all.
		const { failures } = judge('late-blast', '5', { from: 152 });
		expect(failures).not.toEqual([]);
		for (const f of failures) {
			expect(f.startsWith(`${id}/`)).toBe(true);
			expect(f).toContain(`--id ${id})`);
		}
		expect(() => seedOf('final-01')).toThrow('final-01');
	});
});

describe('the recorder', () => {
	const flashes = (n: number, ticks: number): Injected[] =>
		Array.from({ length: n * ticks }, (_, k) => ({
			...{ tick: 1 + Math.floor(k / n), key: `f${k}`, at: { x: STREET.x + (k % 7), y: 1, z: 0 } },
			channels: { flash: { strength: 0.6, reach: 90 }, sound: { strength: 0.5, reach: 60 } }
		}));
	/** `scene` recorded, and the steps of it. */
	function record(scene: CuriousScene, more?: Parameters<typeof recorder>[1]) {
		const { rules, run } = beginScene(scene);
		const { after, trace } = recorder(rules, more);
		const steps: RunStep[] = [];
		let now = run;
		for (let t = 0; t < scene.ticks; t++) {
			const [step] = playOn(scene, now, rules, t, t + 1);
			after(step!);
			steps.push(step!);
			now = step!.run;
		}
		return { steps, trace: trace(), rules };
	}

	it('holds so much and no more, says how much it left out, and changes nothing by it', () => {
		const scouts = [0, 1, 2, 3].map((k) => ({ d: -30 - 4 * k, heading: Math.PI / 2 }));
		const scene = { about: '', scouts, ticks: 40, script: flashes(70, 40) };
		const { steps, trace } = record(scene);
		for (const kind of ['happened', 'senses', 'minds', 'choices', 'orders'] as const)
			expect(trace[kind].length, kind).toBeLessThanOrEqual(ROOM[kind]);
		expect(trace.happened).toHaveLength(ROOM.happened);
		expect(trace.cut.happened).toBe(64 * 40 - ROOM.happened);
		expect(trace.cut.senses).toBeGreaterThan(0);
		expect(trace.faults).toEqual([]);
		// The ledger's own: six a tick over the 64 it has room for.
		expect(trace.dropped).toEqual({ script: 6 * 40 });
		expect(JSON.stringify(trace).length).toBeLessThan(1_000_000);
		expect(linesOf(trace).some((l) => l.startsWith('NO ROOM'))).toBe(true);
		const { rules, run } = beginScene(scene);
		expect(last(steps).run).toEqual(last(playOn(scene, run, rules, 0, 40)).run);
	});

	it('is plain, and begins as late as it is asked to, with what lies about by then', () => {
		const scene = { ...SCENES.smoke, ticks: 120 };
		const { trace } = record(scene, { from: 40 });
		expect(JSON.parse(JSON.stringify(trace))).toEqual(trace);
		expect([trace.from, trace.to]).toEqual([40, 120]);
		expect(trace.happened.map((h) => [h.id, h.onset])).toEqual([['5.6.0', 5]]);
		expect(trace.faults).toEqual([]);
		expect(trace.minds.every((m) => m.from >= 40)).toBe(true);
	});

	it('has one record for as long as nothing changes, and no more of a world that stands still', () => {
		const { trace, steps, rules } = record({ ...SCENES.smoke, ticks: 60 });
		const [look] = trace.senses.filter((r) => r.sensed);
		expect(trace.senses).toHaveLength(1);
		expect(look).toMatchObject({ who: 1, of: '5.6.0', from: 5, to: 60, missed: {} });
		const held = recorder(rules);
		for (let k = 0; k < 5; k++) held.after(last(steps));
		expect(held.trace()).toMatchObject({ from: 60, to: 60 });
	});

	it('says so when one was told what it could not have sensed', () => {
		const { rules, run } = beginScene(SCENES.smoke);
		const { after, trace } = recorder(rules);
		const [step] = playOn(SCENES.smoke, run, rules, 0, 1);
		const [s] = step!.run.scouts!;
		const where = { kind: 'way', sector: 3 } as const;
		const heard: Scout = { ...s!, senses: [{ by: ['sound'], where, salience: 1, age: 0 }] };
		after({ ...step!, run: { ...step!.run, scouts: [heard] } });
		expect(trace().faults).toHaveLength(1);
		expect(() => recorder({ ...rules, scouts: { ...rules.scouts!, colony: undefined! } })).toThrow(
			'evidence'
		);
	});
});

describe('to read', () => {
	it('is in the order it happened, all of it or of one Invid or one thing', () => {
		const { trace } = blast;
		const lines = linesOf(trace);
		const tick = (l: string) => Number(l.trimStart().split(' ')[0]);
		expect(lines.map(tick)).toEqual(lines.map(tick).sort((a, b) => a - b));
		expect(lines.filter((l) => l.includes('HAPPENED'))).toHaveLength(1);
		expect(lines.some((l) => l.includes('flash not in front, sound no such sense'))).toBe(true);
		const first = linesOf(trace, { who: 1 });
		expect(first.some((l) => l.includes('#1 chose'))).toBe(true);
		expect(first.some((l) => l.includes('#2'))).toBe(false);
		const { id } = trace.happened[0]!;
		expect(linesOf(trace, { of: id }).length).toBeLessThan(lines.length);
		expect(linesOf(trace, { of: '1.0.0' })).toEqual([]);
	});
});
