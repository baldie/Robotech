import { describe, expect, it, vi } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultAutopilotTuning } from '../mission/autopilot';
import { DOORS_HOLD_MS, DOORS_MS } from '../mission/doors';
import {
	ARRIVAL_STALL_MS,
	createMission,
	defaultMissionTuning,
	type MissionState
} from '../mission/sequencer';
import { arrivalDue, canReplay, createRun, type Run, type RunRules } from '../run';
import { createArrivalFlow, type ArrivalFlowDeps } from './flow';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const space: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning },
	intro: null,
	autopilot: { ...defaultAutopilotTuning },
	arrives: true
};
const ended = (ms: number): MissionState => ({ ...createMission(), phase: 'ended', phaseMs: ms });
/** A space run whose doors have shut, `ms` after the crossing. */
const after = (ms: number): Run => ({ ...createRun(space, 'title'), mission: ended(ms) });
/** Late enough that the black is down. */
const due = after(DOORS_MS + 2000);
const city = { name: 'Macross City' };
const arrived: Run = { ...createRun(space, 'title'), arrives: false };

/** Lets the module's fetch settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function deps(over: Partial<ArrivalFlowDeps<string, typeof city>> = {}) {
	return {
		load: vi.fn(async () => 'module'),
		build: vi.fn(() => city),
		enter: vi.fn(() => arrived),
		leave: vi.fn(),
		log: vi.fn(),
		...over
	};
}

describe('createArrivalFlow', () => {
	it('does nothing for a run that is not ending into the city', () => {
		const d = deps();
		const flow = createArrivalFlow(d);
		const going = createRun(space, 'title');
		expect(flow.frame(going, false).run).toBe(going);
		expect(d.load).not.toHaveBeenCalled();
	});

	it('fetches as the run ends, builds once the black is down, then enters', async () => {
		const d = deps();
		const flow = createArrivalFlow(d);
		flow.frame(after(10), false);
		expect(d.load).toHaveBeenCalledTimes(1);
		await settle();
		expect(arrivalDue(after(10))).toBe(false);
		expect(flow.frame(after(10), false).run).toEqual(after(10));
		expect(d.build).not.toHaveBeenCalled();
		const built = flow.frame(due, false);
		expect(d.build).toHaveBeenCalledWith('module');
		expect(built.slow).toBe(true);
		expect(built.run).toBe(due);
		expect(built.entered).toBe(false);
		const entered = flow.frame(due, false);
		expect(d.enter).toHaveBeenCalledWith(city, due);
		expect(entered.run).toBe(arrived);
		expect(entered.slow).toBe(true);
		// A biome entry: the card goes up on it (#2006).
		expect(entered.entered).toBe(true);
	});

	it('shows the loading screen for its frames before the build blocks the page (#3015)', async () => {
		const d = deps({ paintFrames: 2 });
		const flow = createArrivalFlow(d);
		// Two frames of loading screen, the fetch still out for the first.
		expect(flow.frame(due, false).loading).toBe(true);
		await settle();
		const first = flow.frame(due, false);
		expect(first.loading).toBe(true);
		expect(first.slow).toBe(false);
		expect(d.build).not.toHaveBeenCalled();
		expect(flow.frame(due, false).slow).toBe(true);
		expect(d.build).toHaveBeenCalledTimes(1);
		expect(flow.frame(due, false).entered).toBe(true);
	});

	it('builds the city only once, and enters it again on the next arrival', async () => {
		const d = deps();
		const flow = createArrivalFlow(d);
		flow.frame(due, false);
		await settle();
		flow.frame(due, false);
		flow.frame(due, false);
		flow.reset();
		flow.frame(due, false);
		expect(d.load).toHaveBeenCalledTimes(1);
		expect(d.build).toHaveBeenCalledTimes(1);
		expect(d.enter).toHaveBeenCalledTimes(2);
	});

	it('holds off while the menu is open: no fetch, no build (M3)', async () => {
		const d = deps();
		const flow = createArrivalFlow(d);
		flow.frame(due, true);
		expect(d.load).not.toHaveBeenCalled();
		flow.frame(due, false);
		await settle();
		expect(flow.frame(due, true).run).toBe(due);
		expect(d.build).not.toHaveBeenCalled();
	});

	describe('the replay after a city that will not come', () => {
		it('offers it at once when the build throws, and logs why (I1)', async () => {
			const error = new Error('no city');
			const d = deps({
				build: vi.fn(() => {
					throw error;
				})
			});
			const flow = createArrivalFlow(d);
			flow.frame(due, false);
			await settle();
			const { run } = flow.frame(due, false);
			expect(run.arrives).toBe(false);
			expect(canReplay(run)).toBe(true);
			expect(d.log).toHaveBeenCalledWith(expect.any(String), error);
			expect(d.enter).not.toHaveBeenCalled();
		});

		it("drops the arrival through the page's strand, so the server drops it too (#835)", async () => {
			const dropped: Run = { ...due, arrives: false };
			const strand = vi.fn(() => dropped);
			const flow = createArrivalFlow({
				...deps({
					build: vi.fn(() => {
						throw new Error('no city');
					})
				}),
				strand
			});
			flow.frame(due, false);
			await settle();
			expect(flow.frame(due, false).run).toBe(dropped);
			expect(strand).toHaveBeenCalledWith(due);
		});

		it('offers it when the fetch fails, and fetches again next time (M1)', async () => {
			const load = vi
				.fn<() => Promise<string>>()
				.mockRejectedValueOnce(new Error('offline'))
				.mockResolvedValue('module');
			const d = deps({ load });
			const flow = createArrivalFlow(d);
			flow.frame(due, false);
			await settle();
			const { run } = flow.frame(due, false);
			expect(canReplay(run)).toBe(true);
			expect(d.log).toHaveBeenCalled();
			flow.reset();
			flow.frame(due, false);
			await settle();
			flow.frame(due, false);
			expect(flow.frame(due, false).run).toBe(arrived);
			expect(load).toHaveBeenCalledTimes(2);
		});
		it('waits out a slow load: no replay at 12 s, and the city still comes (#904)', async () => {
			let land: (module: string) => void = () => {};
			const load = vi.fn(() => new Promise<string>((resolve) => (land = resolve)));
			const d = deps({ load });
			const flow = createArrivalFlow(d);
			const shut = DOORS_MS + DOORS_HOLD_MS;
			for (let ms = 10; ms < shut + ARRIVAL_STALL_MS; ms += 500) {
				const { run } = flow.frame(after(ms), false);
				expect(run.arrives).toBe(true);
				expect(canReplay(run)).toBe(false);
			}
			expect(flow.failed).toBe(false);
			land('module');
			await settle();
			const late = after(shut + ARRIVAL_STALL_MS - 100);
			flow.frame(late, false);
			expect(flow.frame(late, false).run).toBe(arrived);
			expect(d.log).not.toHaveBeenCalled();
		});

		it('gives up on a load that never comes back, says so, and fetches again next time', async () => {
			const load = vi
				.fn<() => Promise<string>>()
				.mockReturnValueOnce(new Promise<string>(() => {}))
				.mockResolvedValue('module');
			const d = deps({ load });
			const flow = createArrivalFlow(d);
			const stalled = after(DOORS_MS + DOORS_HOLD_MS + ARRIVAL_STALL_MS);
			flow.frame(due, false);
			const { run } = flow.frame(stalled, false);
			expect(run.arrives).toBe(false);
			expect(canReplay(run)).toBe(true);
			expect(flow.failed).toBe(true);
			expect(d.log).toHaveBeenCalledWith(expect.stringContaining('too long'), null);
			flow.reset();
			expect(flow.failed).toBe(false);
			flow.frame(due, false);
			await settle();
			flow.frame(due, false);
			expect(flow.frame(due, false).run).toBe(arrived);
		});

		it('ignores a fetch from a run that gave up when it fails later', async () => {
			let reject: (error: Error) => void = () => {};
			const load = vi
				.fn<() => Promise<string>>()
				.mockReturnValueOnce(new Promise<string>((_, no) => (reject = no)))
				.mockResolvedValue('module');
			const d = deps({ load });
			const flow = createArrivalFlow(d);
			flow.frame(after(DOORS_MS + DOORS_HOLD_MS + ARRIVAL_STALL_MS), false);
			flow.reset();
			flow.frame(due, false);
			reject(new Error('late'));
			await settle();
			flow.frame(due, false);
			expect(flow.frame(due, false).run).toBe(arrived);
		});

		it('reports a failed build as failed, for the prompt', async () => {
			const d = deps({
				build: vi.fn(() => {
					throw new Error('no city');
				})
			});
			const flow = createArrivalFlow(d);
			flow.frame(due, false);
			await settle();
			flow.frame(due, false);
			expect(flow.failed).toBe(true);
		});
	});

	describe('reset', () => {
		it('leaves the city only after an arrival into it (C1)', async () => {
			const d = deps();
			const flow = createArrivalFlow(d);
			// ?biome=city from the start: nothing arrived, the city stays.
			flow.reset();
			expect(d.leave).not.toHaveBeenCalled();
			expect(flow.arrived).toBe(false);
			flow.frame(due, false);
			await settle();
			flow.frame(due, false);
			flow.frame(due, false);
			expect(flow.arrived).toBe(true);
			flow.reset();
			expect(d.leave).toHaveBeenCalledWith(city);
			expect(flow.arrived).toBe(false);
			flow.reset();
			expect(d.leave).toHaveBeenCalledTimes(1);
		});
	});
});
