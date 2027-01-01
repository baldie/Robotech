// What an Invid shows of something it noticed (#4064), through the real voice on a made-up bus.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHealth } from '../core/combat/damage';
import type { InvidCue } from '../core/earth/colony/cues';
import { wireInvidAudio } from './invidAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const EAR = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const at = { x: 0, y: 0, z: 5 };
const cue = (id = 1, more: Partial<InvidCue> = {}): InvidCue => ({
	...{ id, kind: 'scout', what: 'lost', at, novel: 1 },
	...more
});
const param = () => ({ value: 0, setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
const node = () => ({ connect: (to: unknown) => to, disconnect: vi.fn() });

function bus() {
	const started = vi.fn();
	const sources: { onended: (() => void) | null }[] = [];
	const ctx = {
		...{ state: 'running', currentTime: 0 },
		createBuffer: (_: number, n: number, rate: number) => ({
			duration: n / rate,
			getChannelData: () => new Float32Array(n)
		}),
		createBufferSource: () => {
			const s = { ...node(), playbackRate: param(), onended: null, start: started, stop: vi.fn() };
			sources.push(s);
			return s;
		},
		createGain: () => ({ ...node(), gain: param() }),
		createStereoPanner: () => ({ ...node(), pan: param() })
	};
	/** What sounds comes to its end. */
	const end = () => sources.forEach((s) => s.onended?.());
	return { ctx, out: node(), started, end };
}
const wired = (b: ReturnType<typeof bus>, search = '?invidvoice=crab') =>
	wireInvidAudio({
		...{ engine: { bus: () => b }, search, onEarth: true, lowPower: () => false }
	} as unknown as SoundWireDeps);
type Wire = ReturnType<typeof wired>;
const scout = {
	...{ id: 1, position: at, health: createHealth('grunt'), alert: { state: 'unaware' } }
};
const run = (clock: number) => ({ clock, scouts: [scout] });
const step = (w: Wire, clock: number, invidCues: InvidCue[]) =>
	w.step!({ step: { invidCues }, run: run(clock), ear: EAR } as unknown as SoundStepCtx);
const frame = (w: Wire, clock: number, paused = false) =>
	w.frame!({
		...{ run: run(clock), rules: {}, inCity: true, paused, ended: null, ear: EAR }
	} as unknown as SoundFrameCtx);
const ready = async (w: Wire) =>
	void (await vi.waitFor(() => expect(w.stepVoiced({} as never)).not.toBeNull(), 10_000));

afterEach(() => void vi.restoreAllMocks());

describe('wireInvidAudio and what they notice (#4064)', () => {
	it('plays one for a crowd at once, and the same again after a new run', async () => {
		const b = bus();
		const w = wired(b);
		await ready(w);
		step(w, 1000, [cue(1), cue(2), cue(3)]);
		frame(w, 1000);
		b.end();
		step(w, 1500, [cue(1), cue(2)]);
		frame(w, 1500);
		expect(b.started).toHaveBeenCalledTimes(1);
		w.reset!();
		step(w, 2000, [cue(1)]);
		frame(w, 2000);
		expect(b.started).toHaveBeenCalledTimes(2);
	});

	it('plays none while paused or with the tab hidden, and none of those after', async () => {
		const b = bus();
		const w = wired(b);
		await ready(w);
		step(w, 1000, [cue(1)]);
		frame(w, 1000, true);
		b.ctx.state = 'suspended';
		step(w, 20_000, [cue(2)]);
		frame(w, 20_000);
		b.ctx.state = 'running';
		frame(w, 20_016);
		expect(b.started).not.toHaveBeenCalled();
	});

	it("plays none with today's sounds", () => {
		const b = bus();
		const w = wired(b, '');
		step(w, 1000, [cue()]);
		frame(w, 1000);
		expect(b.started).not.toHaveBeenCalled();
	});
});
