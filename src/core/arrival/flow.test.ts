import { describe, expect, it, vi } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultAutopilotTuning } from '../mission/autopilot';
import { DOORS_MS } from '../mission/doors';
import { createMission, defaultMissionTuning, type MissionState } from '../mission/sequencer';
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
		const entered = flow.frame(due, false);
		expect(d.enter).toHaveBeenCalledWith(city, due);
		expect(entered.run).toBe(arrived);
		expect(entered.slow).toBe(true);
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
