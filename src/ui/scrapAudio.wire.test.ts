import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	step: vi.fn(),
	stopWork: vi.fn(),
	stop: vi.fn(),
	working: false
}));
vi.mock('./scrapAudio', () => ({
	createScrapAudio: () => {
		audio.made();
		return audio;
	}
}));

import { staticClosure } from '../../tools/budget/bootChunk';
import { STEP_MS } from '../core/loop';
import wireScrapAudio from './scrapAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const wire = () => wireScrapAudio({ engine: {} } as unknown as SoundWireDeps);

const earthRun = { scrap: { have: 0, spots: [], laid: 0, seed: 1 }, death: { mia: false } };
const cityRun = { death: { mia: false } };

const frameCtx = (over: object = {}) =>
	({
		run: earthRun,
		rules: {},
		paused: false,
		ended: null,
		...over
	}) as unknown as SoundFrameCtx;

const stepCtx = (scrap: object | undefined, over: object = {}) =>
	({
		step: { scrap, run: { clock: 120 * STEP_MS } },
		run: earthRun,
		rules: {},
		...over
	}) as unknown as SoundStepCtx;

beforeEach(() => {
	vi.clearAllMocks();
	audio.working = false;
});

describe('wireScrapAudio (#3465)', () => {
	it('never loads off Earth (Macross City and space), and warms on Earth only', async () => {
		const w = wire();
		w.frame!(frameCtx({ run: cityRun }));
		w.step!(stepCtx(undefined, { run: cityRun }));
		expect(audio.made).not.toHaveBeenCalled();

		w.frame!(frameCtx());
		await vi.waitFor(() => expect(audio.warm).toHaveBeenCalledTimes(1));
		expect(audio.made).toHaveBeenCalledTimes(1);
	});

	it('forwards step.scrap cues and stops the working loop on pause, MIA, end, leave and reset', async () => {
		const w = wire();
		w.frame!(frameCtx());
		await vi.waitFor(() => expect(audio.warm).toHaveBeenCalled());

		const working = { working: { x: 1, y: 0, z: 2 } };
		w.step!(stepCtx(working));
		expect(audio.step).toHaveBeenLastCalledWith(working, 120);

		// Releasing Use while a loop is sounding still steps so the loop fades out.
		audio.working = true;
		w.step!(stepCtx(undefined));
		expect(audio.step).toHaveBeenLastCalledWith(undefined, 120);

		// Once idle, steps with no scrap event are skipped completely.
		audio.working = false;
		w.step!(stepCtx(undefined));
		expect(audio.step).toHaveBeenCalledTimes(2);

		// Pause stops the working loop.
		w.frame!(frameCtx({ paused: true }));
		expect(audio.stopWork).toHaveBeenCalledTimes(1);

		// MIA stops the working loop on both step and frame.
		const miaRun = { ...earthRun, death: { mia: true } };
		w.step!(stepCtx(working, { run: miaRun }));
		expect(audio.stopWork).toHaveBeenCalledTimes(2);
		expect(audio.step).toHaveBeenCalledTimes(2);
		w.frame!(frameCtx({ run: miaRun }));
		expect(audio.stopWork).toHaveBeenCalledTimes(3);

		// Run end (quit) stops the working loop.
		const quitRun = { ...earthRun, waves: { over: 'quit' } };
		w.step!(stepCtx(working, { run: quitRun }));
		expect(audio.stopWork).toHaveBeenCalledTimes(4);

		// Leaving Earth stops all voices cleanly.
		w.frame!(frameCtx({ run: cityRun }));
		expect(audio.stop).toHaveBeenCalledTimes(1);

		// Run reset stops all voices cleanly.
		w.reset!();
		expect(audio.stop).toHaveBeenCalledTimes(2);
	});

	it('keeps core/run out of the lazy sound chunk and core/audio/scrap out of the boot wire (#1432)', () => {
		const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
		const sounds = staticClosure('src/ui/scrapAudio.ts', read);
		expect(sounds).toContain('src/core/audio/scrap.ts');
		expect(sounds).not.toContain('src/core/run.ts');
		const wiring = staticClosure('src/ui/scrapAudio.wire.ts', read);
		expect(wiring).not.toContain('src/core/audio/scrap.ts');
	});
});
