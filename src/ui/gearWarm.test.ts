import { transpileModule, ScriptTarget } from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GearHeard } from '../core/audio/gear';
import mainSource from '../main.ts?raw';
import { createGearAudio, GEAR_URLS } from './gearAudio';
import { gearStepWarm } from './gearWarm';

/** What main.ts's gear lines read of a step. */
interface Step {
	run: { gear?: object; clock: number };
	landing?: GearHeard;
}

/** main.ts's text from `from` up to `to`; throws if either has gone. */
function cut(from: string, to: string): string {
	const start = mainSource.indexOf(from);
	const end = mainSource.indexOf(to, start);
	if (start < 0 || end < 0) throw new Error(`main.ts no longer holds "${from}" … "${to}"`);
	return mainSource.slice(start, end);
}

/**
 * main.ts's own landing gear lines, running. It cannot be imported (it builds a
 * WebGL engine), so its loader and its per-step lines are cut out of the source
 * and run as they are, with the real `createGearAudio` behind the `import()`.
 * Undo the wiring in main.ts and the sound goes missing here too.
 */
function mainGearStep(engineSound: Parameters<typeof createGearAudio>[0]): (step: Step) => void {
	const load = cut('let gearAudio: GearAudio | null', "/** The shop's purchase sounds (#2178");
	const perStep = cut('// The landing gear (#1513): its whine', '// The shop (#2178)');
	const code = `${load}\nreturn (step) => {\n${perStep}\n};`.replace(
		"import('./ui/gearAudio')",
		'importGearAudio()'
	);
	const js = transpileModule(code, { compilerOptions: { target: ScriptTarget.ES2022 } }).outputText;
	return new Function('engineSound', 'gearStepWarm', 'STEP_MS', 'importGearAudio', js)(
		engineSound,
		gearStepWarm,
		1000 / 60,
		async () => ({ createGearAudio })
	) as (step: Step) => void;
}

describe('the landing gear sound on the first launch after a page load (#3793)', () => {
	const fetched: string[] = [];
	const started: string[] = [];
	const ctx = {
		state: 'running',
		decodeAudioData: async (data: { url: string }) => data,
		createBufferSource: () => {
			const source = {
				buffer: null as { url: string } | null,
				connect() {},
				disconnect() {},
				start: () => started.push(source.buffer!.url)
			};
			return source;
		},
		createGain: () => ({ gain: { value: 0 }, connect() {}, disconnect() {} })
	};
	/** Lets the module import, the fetches and the decodes finish. */
	const settle = () => new Promise((r) => setTimeout(r));

	beforeEach(() => {
		fetched.length = 0;
		started.length = 0;
		vi.stubGlobal('Audio', function () {
			return { canPlayType: () => 'probably' };
		});
		vi.stubGlobal('fetch', async (url: string) => {
			fetched.push(url);
			return { ok: true, arrayBuffer: async () => ({ url }) };
		});
	});
	afterEach(() => void vi.unstubAllGlobals());

	it('plays landing_gear on the first gear-up cue, from the title through main.ts', async () => {
		let bus: unknown = null;
		const step = mainGearStep({ bus: () => bus as never });
		const flying = { run: { gear: {}, clock: 0 } };

		// The title: the run has gear already, but no gesture yet, so no AudioContext.
		step(flying);
		await settle();
		step(flying);
		await settle();
		expect(fetched).toEqual([]);

		// The launch press makes the bus; the steps before the craft clears the bow go by.
		bus = { ctx, out: {} };
		step(flying);
		step(flying);
		await settle();

		step({ run: { gear: {}, clock: 8550 }, landing: { gear: 'up' } });
		expect(started, 'the clips started by the first cue').toEqual([GEAR_URLS.landing_gear.ogg]);
		// Asking every step fetched each clip once.
		expect(fetched.sort()).toEqual(
			Object.values(GEAR_URLS)
				.map((u) => u.ogg)
				.sort()
		);
	});

	it('fetches nothing for a run without gear', async () => {
		const step = mainGearStep({ bus: () => ({ ctx, out: {} }) as never });
		step({ run: { clock: 0 } });
		await settle();
		step({ run: { clock: 0 } });
		await settle();
		expect(fetched).toEqual([]);
	});
});
