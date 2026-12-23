import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
	parsePipeArgs,
	report,
	SCRIPT,
	statsOf,
	ticksOf,
	WORKER_SLOWDOWN,
	type PipeFrame,
	type PipeRun
} from './pipe.ts';

const frame = (tick: number, intervalMs: number, loopMs = 10, renderMs = 4): PipeFrame => ({
	tick,
	intervalMs,
	loopMs,
	renderMs
});

describe('the background-server bench (#2768)', () => {
	it('counts sim ticks as the loop does: the rest carried, a long frame capped', () => {
		expect(ticksOf([1000 / 60 + 0.01, 25.1, 25.1])).toEqual([1, 1, 2]);
		expect(ticksOf([5000])).toEqual(ticksOf([250]));
	});

	it("takes a segment's frames, and calls a hitch against the whole run's median", () => {
		const frames = [frame(0, 20), frame(1, 20), frame(480, 20), frame(490, 90, 60, 10)];
		const form = statsOf(frames, 'form');
		expect(form.frames).toBe(2);
		expect(form.hitches).toBe(1);
		expect(form.worstMs).toBe(90);
		expect(form.work.p99).toBe(60);
		// 6 ms and 50 ms of step over 1 and 6 ticks.
		expect(form.stepPerTick).toBeCloseTo(56 / 7);
		expect(statsOf([], 'all').interval.p50).toBe(0);
	});

	it('plays its keys in order, each let go after it is pressed', () => {
		const ticks = SCRIPT.map((s) => s.tick);
		expect(ticks).toEqual([...ticks].sort((a, b) => a - b));
		for (const [i, s] of SCRIPT.entries())
			if (s.type === 'keyup')
				expect(SCRIPT.slice(0, i).some((d) => d.type === 'keydown' && d.code === s.code)).toBe(
					true
				);
	});

	it("slows the Worker's thread: a message costs `rate` times its time, its answer held till then", () => {
		let now = 0;
		const posts: { at: number; m: unknown }[] = [];
		let hear: ((e: unknown) => void) | null = null;
		const self: Record<string, unknown> = {
			addEventListener: (_: string, f: (e: unknown) => void) => (hear = f),
			postMessage: (m: unknown) => posts.push({ at: now, m })
		};
		// Each look at the clock while it waits is a millisecond gone by.
		const context = { self, performance: { now: () => now++ } };
		runInNewContext(WORKER_SLOWDOWN(4), context);
		(self['addEventListener'] as (t: string, f: () => void) => void)('message', () => {
			now += 100;
			(self['postMessage'] as (m: unknown) => void)('answer');
		});
		now = 0;
		hear!({});
		expect(posts.map((p) => p.m)).toEqual(['answer']);
		expect(posts[0]!.at).toBeGreaterThanOrEqual(400);
		expect(posts[0]!.at).toBeLessThan(420);
		// Outside a message it posts at once: the Worker's `ready`.
		(self['postMessage'] as (m: unknown) => void)('ready');
		expect(posts[1]!.m).toBe('ready');
	});

	it('refuses arguments that measure nothing', () => {
		expect(parsePipeArgs([])).toMatchObject({ reps: 3, cpu: 4, draw: false });
		expect(parsePipeArgs(['--mode', 'worker'])).toMatchObject({ modes: ['worker'] });
		expect(parsePipeArgs(['--reps', 'x'])).toMatch(/--reps/);
		expect(parsePipeArgs(['--cpu', '0.5'])).toMatch(/--cpu/);
		expect(parsePipeArgs(['--mode', 'both'])).toMatch(/--mode/);
	});

	it('sets off beside on, a dash for what was not run', () => {
		const run = {
			mode: 'loopback',
			marks: { control: 2000, foesMove: 2000, caughtUp: 2000, worldPostMs: 0 },
			frames: [frame(0, 20)],
			answerMs: [],
			heapMB: { page: 100, worker: 0 },
			processMB: null
		} as unknown as PipeRun;
		expect(report([run], true)).toContain('| Load to first control, s | 2.0 (2.0–2.0) | - |');
	});
});
