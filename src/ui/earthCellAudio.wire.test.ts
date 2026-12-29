import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	step: vi.fn(),
	frame: vi.fn(),
	stop: vi.fn(),
	pourReady: false
}));
vi.mock('./earthCellAudio', () => ({
	createEarthCellAudio: () => {
		audio.made();
		return audio;
	}
}));

import { staticClosure } from '../../tools/budget/bootChunk';
import type { RunStep } from '../core/run';
import { wireEarthCellAudio } from './earthCellAudio.wire';
import type { SoundFrameCtx, SoundWireDeps } from './soundWire';

const wire = () => wireEarthCellAudio({ engine: {} } as unknown as SoundWireDeps);

const run = { tank: { level: 1, max: 4 }, cells: { belt: 2, pourMs: 100 }, death: {} };
const ctx = (over: object = {}) =>
	({ run, rules: { drive: {} }, paused: false, ended: null, ...over }) as unknown as SoundFrameCtx;
const step = (cells: object | undefined, level = 1) =>
	({ cells, run: { tank: { level, max: 4 } } }) as unknown as RunStep;

beforeEach(() => {
	vi.clearAllMocks();
	audio.pourReady = false;
	audio.step.mockReturnValue({ pickup: false, droplet: false });
});

describe('wireEarthCellAudio (#3457, #3721)', () => {
	it('loads on Earth only, pours while held and falls silent when paused, over or off Earth', async () => {
		const w = wire();
		w.frame!(ctx({ run: { death: {} } }));
		w.stepCells(step(undefined), 0, null);
		expect(audio.made).not.toHaveBeenCalled();
		w.frame!(ctx());
		await vi.waitFor(() => expect(audio.warm).toHaveBeenCalled());
		w.frame!(ctx());
		w.frame!(ctx({ paused: true }));
		w.frame!(ctx({ ended: 0 }));
		w.frame!(ctx({ run: { death: {} } }));
		expect(audio.frame.mock.calls).toEqual([[0.25], [null], [null], [null]]);
		expect(audio.made).toHaveBeenCalledTimes(1);
		w.reset!();
		expect(audio.stop).toHaveBeenCalledTimes(1);
	});

	it("leaves the synth sounds whatever David's clips have not covered", async () => {
		const w = wire();
		const both = { gathered: { cans: 1, beads: 3 }, filled: true };
		// Not loaded yet: everything stays as it was.
		expect(w.stepCells(step(both), 1, null)).toEqual({ chime: true, cans: true, beads: true });
		await vi.waitFor(() => expect(audio.warm).toHaveBeenCalled());
		audio.pourReady = true;
		audio.step.mockReturnValue({ pickup: true, droplet: false });
		expect(w.stepCells(step(both), 7, null)).toEqual({ chime: false, cans: false, beads: true });
		expect(audio.step).toHaveBeenLastCalledWith(both, 7, null);
		// A full tank keeps today's chime until earth_tank_full arrives.
		expect(w.stepCells(step({ filled: true }, 4), 8, null).chime).toBe(true);
		expect(w.stepCells(step(undefined), 9, null)).toEqual({
			chime: false,
			cans: false,
			beads: false
		});
	});

	it('shares no core/run between the first load and the sounds, which would split its chunk (#1432)', () => {
		const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
		const sounds = staticClosure('src/ui/earthCellAudio.ts', read);
		expect(sounds).toContain('src/core/audio/earthCells.ts');
		expect(sounds).not.toContain('src/core/run.ts');
		const wiring = staticClosure('src/ui/earthCellAudio.wire.ts', read);
		expect(wiring).toContain('src/core/run.ts');
		expect(wiring).not.toContain('src/core/audio/earthCells.ts');
	});
});
