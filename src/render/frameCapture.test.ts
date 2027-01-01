import { describe, expect, it } from 'vitest';
import { missedVsyncs, quantile, summarizeCapture, VSYNC_MS } from './captureSummary';
import { createFrameCapture } from './frameCapture';
import type { PerfFrame } from './perfProbe';

const ctx = {
	options: 'all at default',
	run: 'capture-20261218T0312Z',
	at: '2026-12-18T03:12:00.000Z',
	commit: 'abc1234',
	device: 'on-device',
	browser: 'test',
	profile: '412x839 css at DPR 2.63, drawn at 1082x2202',
	renderer: 'test gpu',
	scenario: 'play, biome=city',
	jsHeapMB: 'unknown' as const,
	notes: ''
};

const frame = (intervalMs: number, gpuMs = Number.NaN): PerfFrame => ({
	intervalMs,
	loopMs: 8,
	renderMs: 5,
	gpuMs,
	drawCalls: 120,
	activeMeshes: 300
});

/** A capture of these intervals, the settle frames after start skipped. */
function record(intervals: readonly number[], gpuMs = Number.NaN) {
	const c = createFrameCapture(64);
	c.start();
	c.frame(frame(16.7));
	c.frame(frame(16.7));
	for (const iv of intervals) c.frame(frame(iv, gpuMs));
	return c;
}

describe('the frame capture (#1993)', () => {
	it('counts whole missed vsyncs, none at or under 16.67 ms', () => {
		expect(missedVsyncs(VSYNC_MS)).toBe(0);
		expect(missedVsyncs(17.1)).toBe(0);
		expect(missedVsyncs(33.4)).toBe(1);
		expect(missedVsyncs(50)).toBe(2);
		expect(missedVsyncs(100)).toBe(5);
	});

	it('takes the nearest-rank quantile, skipping NaN, null when nothing is left', () => {
		expect(quantile([1, 2, 3, 4], 4, 0.5)).toBe(3);
		expect(quantile([Number.NaN, 5], 2, 0.95)).toBe(5);
		expect(quantile([Number.NaN], 1, 0.95)).toBeNull();
	});

	it('exports the playbook §1 numbers in the ledger snapshot shape', () => {
		const c = record([16.7, 16.6, 33.3, 50, 16.7, 16.7, 100, 16.7]);
		const s = summarizeCapture(c.stop(), ctx);
		expect(s).toMatchObject({
			v: 1,
			tool: 'capture',
			reps: 1,
			frames: 8,
			missedFrames: 1 + 2 + 5,
			framesOver16Ms: 7,
			longestSlowRun: 2,
			worstHitchesMs: [100, 50, 33.3],
			counts: { drawCalls: 120, activeMeshes: 300 },
			load: { firstFrameMs: 'unknown', flyableMs: 'unknown' },
			memoryMB: 'unknown'
		});
		expect(s.intervalMs.p99).toBe(100);
		expect(s.workMs).toEqual({ cpuP95: 8, stepP95: 3, renderP95: 5, gpuP95: 'unknown' });
	});

	it('reports GPU time only from a timer query', () => {
		const s = summarizeCapture(record([16.7, 16.7], 4.5).stop(), ctx);
		expect(s.workMs.gpuP95).toBe(4.5);
	});

	it('names the run clock and core events of the frame a hitch followed', () => {
		const c = createFrameCapture(64);
		c.start();
		c.frame(frame(16.7));
		c.frame(frame(16.7));
		c.step(1000, { run: {}, contact: null, hit: null, gun: { shots: [1] }, foeDown: true });
		c.frame(frame(16.7));
		c.step(1016.4, { run: {}, contact: null, empty: [], gun: { shots: [], events: [] } });
		c.frame(frame(66.7));
		c.frame(frame(50));
		const [first, second] = summarizeCapture(c.stop(), ctx).hitches;
		expect(first).toMatchObject({ ms: 66.7, clockMs: 1000, events: 'gun foeDown' });
		// A step that fired nothing names no gun, and the clock is whole ms.
		expect(second).toMatchObject({ ms: 50, clockMs: 1016, events: '' });
	});

	it("leaves states out of a hitch's events (#4472)", () => {
		const c = createFrameCapture(64);
		c.start();
		c.frame(frame(16.7));
		c.frame(frame(16.7));
		const zone = { at: [0, 0, 0], radius: 40, warn: true, left: 900, inZone: null };
		c.step(1000, {
			run: {},
			contact: null,
			hit: null,
			noticed: 0.6,
			held: 'card',
			barrage: zone,
			foot: { aboard: true, exited: false }
		});
		c.step(1016, {
			run: {},
			noticed: 0.6,
			gun: { shots: [1] },
			barrage: { ...zone, siren: true },
			foot: { aboard: true, footfall: true }
		});
		c.frame(frame(16.7));
		c.frame(frame(66.7));
		const [h] = summarizeCapture(c.stop(), ctx).hitches;
		expect(h!.events).toBe('gun barrage foot');
		expect(h!.events).not.toContain('noticed');
		expect(h!.events).not.toContain('held');
	});

	it('does not tag a machine under the pilot, only what it did (#4472)', () => {
		const c = createFrameCapture(64);
		c.start();
		c.frame(frame(16.7));
		c.frame(frame(16.7));
		const idle = { slide: 0 };
		c.step(1000, { run: {}, full: [{}], drive: { step: idle, bike: true }, bolted: idle });
		c.step(1016, { run: {}, drive: { step: { slide: 2, brake: 5, skid: true }, bike: true } });
		c.frame(frame(16.7));
		c.frame(frame(66.7));
		expect(summarizeCapture(c.stop(), ctx).hitches[0]!.events).toBe('');
		const d = createFrameCapture(64);
		d.start();
		d.frame(frame(16.7));
		d.frame(frame(16.7));
		d.step(1000, { run: {}, drive: { step: { slide: 0, bump: 9 } } });
		d.frame(frame(16.7));
		d.frame(frame(66.7));
		expect(summarizeCapture(d.stop(), ctx).hitches[0]!.events).toBe('drive');
	});

	it('gives a hitch the step and render time of its own long frame (#4472)', () => {
		const c = createFrameCapture(64);
		c.start();
		c.frame(frame(16.7));
		c.frame(frame(16.7));
		c.frame({ ...frame(16.7), loopMs: 30, renderMs: 4 });
		c.frame({ ...frame(70), loopMs: 9, renderMs: 6 });
		c.frame({ ...frame(16.7), loopMs: 2, renderMs: 1 });
		const [h] = summarizeCapture(c.stop(), ctx).hitches;
		// The 70 ms interval followed the 30 ms frame: its times, not the 9 ms one's.
		expect(h).toMatchObject({ ms: 70, stepMs: 26, renderMs: 4 });
	});

	it('opens the copied line with the options that were on (#2817)', () => {
		const line = JSON.stringify(summarizeCapture(record([16.7]).stop(), ctx));
		expect(line.startsWith('{"options":"all at default","v":1,')).toBe(true);
	});

	it('keeps only the worst hitches', () => {
		const s = summarizeCapture(record([20, 30, 40, 50, 60, 70, 80, 90]).stop(), ctx);
		expect(s.worstHitchesMs).toEqual([90, 80, 70, 60, 50]);
	});

	it('drops paused frames and the menu closing after them, counting one gap', () => {
		const c = record([16.7]);
		c.paused = true;
		c.frame(frame(16.7));
		c.frame(frame(16.7));
		c.paused = false;
		c.frame(frame(80));
		c.frame(frame(16.7));
		c.frame(frame(16.7));
		const s = summarizeCapture(c.stop(), ctx);
		expect(s.frames).toBe(2);
		expect(s.gaps).toBe(1);
		expect(s.missedFrames).toBe(0);
	});

	it('records nothing before start or after stop, and stops itself when full', () => {
		const c = createFrameCapture(4);
		c.frame(frame(16.7));
		expect(c.frames).toBe(0);
		c.start();
		for (let i = 0; i < 10; i++) c.frame(frame(16.7));
		expect(c.state).toBe('done');
		expect(c.frames).toBe(4);
		c.frame(frame(16.7));
		expect(c.stop().count).toBe(4);
	});
});
