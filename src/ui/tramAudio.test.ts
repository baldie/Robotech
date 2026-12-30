import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTramAudio } from './tramAudio';

// A fake context: every node records where it was connected.
function node(name: string) {
	const param = () => ({
		value: 0,
		setValueAtTime: vi.fn(),
		setTargetAtTime: vi.fn(),
		cancelScheduledValues: vi.fn(),
		linearRampToValueAtTime: vi.fn()
	});
	return {
		name,
		buffer: null as unknown,
		loop: false,
		gain: param(),
		pan: param(),
		playbackRate: param(),
		connect: vi.fn(),
		disconnect: vi.fn(),
		start: vi.fn(),
		stop: vi.fn(),
		onended: null as null | (() => void)
	};
}

function setup() {
	const pans: ReturnType<typeof node>[] = [];
	const ctx = {
		currentTime: 0,
		createBufferSource: () => node('source'),
		createGain: () => node('gain'),
		createStereoPanner: () => {
			const p = node('pan');
			pans.push(p);
			return p;
		},
		decodeAudioData: async () => ({ duration: 4 })
	};
	vi.stubGlobal(
		'Audio',
		class {
			canPlayType = () => 'probably';
		}
	);
	vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }));
	return { ctx, pans, out: node('out'), outside: node('outside') };
}

const near = { at: { x: 0, y: 0, z: 0 }, speed: 20 };
const ear = {
	eye: { x: 5, y: 0, z: 0 },
	target: { x: 5, y: 0, z: 1 },
	up: { x: 0, y: 1, z: 0 }
};

async function run(bus: Record<string, unknown>) {
	const audio = createTramAudio({ bus: () => bus as never });
	audio.frame([near], 20, ear);
	await new Promise((r) => setTimeout(r, 0));
	audio.frame([near], 20, ear);
	return audio;
}

describe('the tram loop’s bus (#3795)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('plays on the outside bus, so the walls muffle it', async () => {
		const { ctx, pans, out, outside } = setup();
		const audio = await run({ ctx, out, outside });
		expect(audio.playing).toBe(1);
		expect(pans[0]!.connect).toHaveBeenCalledWith(outside);
		expect(pans[0]!.connect).not.toHaveBeenCalledWith(out);
	});

	it('plays on the near bus when there is no outside bus', async () => {
		const { ctx, pans, out } = setup();
		const audio = await run({ ctx, out });
		expect(audio.playing).toBe(1);
		expect(pans[0]!.connect).toHaveBeenCalledWith(out);
	});
});
