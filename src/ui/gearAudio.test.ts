import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGearAudio } from './gearAudio';

// #3793: the first launch lost the gear sound because warm() ran before the
// AudioContext existed and nothing asked again before the cue.
describe('the landing gear sound on the first launch (#3793)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('loads the clip when warm() runs again once the bus exists', async () => {
		const fetched: string[] = [];
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType = () => 'probably';
			}
		);
		vi.stubGlobal('fetch', async (url: string) => {
			fetched.push(url);
			return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
		});
		const started: number[] = [];
		const ctx = {
			state: 'running',
			decodeAudioData: async () => ({}),
			createBufferSource: () => ({ connect() {}, disconnect() {}, start: () => started.push(1) }),
			createGain: () => ({ gain: { value: 0 }, connect() {}, disconnect() {} })
		} as unknown as AudioContext;
		let bus: { ctx: AudioContext; out: AudioNode } | null = null;
		const gear = createGearAudio({ bus: () => bus as never });
		gear.warm();
		expect(fetched).toHaveLength(0);
		bus = { ctx, out: {} as AudioNode };
		gear.warm();
		await new Promise((r) => setTimeout(r, 10));
		expect(fetched.some((u) => u.includes('landing_gear'))).toBe(true);
		gear.step({ gear: 'up' } as never, 0);
		expect(started.length).toBeGreaterThan(0);
	});
});
