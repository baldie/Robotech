import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWING_SOUND } from '../core/audio/swingDoors';
import { createSwingDoorAudio } from './swingDoorAudio';

class Node {
	to: unknown = null;
	disconnected = false;
	connect(to: unknown) {
		this.to = to;
		return to;
	}
	disconnect() {
		this.disconnected = true;
		this.to = null;
	}
}
class Gain extends Node {
	gain = { value: 0 };
}
class Pan extends Node {
	pan = { value: 0 };
}
class Source extends Node {
	buffer: { url?: string } | null = null;
	playbackRate = { value: 1 };
	started = false;
	onended: (() => void) | null = null;
	start() {
		this.started = true;
	}
}

function world() {
	const sources: Source[] = [];
	const gains: Gain[] = [];
	const pans: Pan[] = [];
	const out = new Node();
	const ctx = {
		state: 'running',
		currentTime: 0,
		createBufferSource() {
			const s = new Source();
			sources.push(s);
			return s;
		},
		createGain() {
			const g = new Gain();
			gains.push(g);
			return g;
		},
		createStereoPanner() {
			const p = new Pan();
			pans.push(p);
			return p;
		},
		decodeAudioData: (buf: { url?: string }) => Promise.resolve(buf)
	};
	const audio = createSwingDoorAudio({ bus: () => ({ ctx, out }) as never }, { random: () => 0.5 });
	return { audio, ctx, out, sources, gains, pans };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const asked = vi.fn((url: string) =>
	Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve({ url }) })
);
const ear = {
	eye: { x: 0, y: 1.6, z: 0 },
	target: { x: 0, y: 1.6, z: 1 },
	up: { x: 0, y: 1, z: 0 }
};

beforeEach(() => {
	asked.mockClear();
	vi.stubGlobal('fetch', asked);
	vi.stubGlobal(
		'Audio',
		class {
			canPlayType() {
				return 'probably';
			}
		}
	);
});
afterEach(() => vi.unstubAllGlobals());

describe('createSwingDoorAudio (#3456)', () => {
	it('warms both Earth door clips once and plays David’s files panned toward the doorway', async () => {
		const w = world();
		w.audio.warm();
		w.audio.warm();
		await settle();
		expect(asked).toHaveBeenCalledTimes(2);

		w.audio.play(
			[
				{ kind: 'push', at: { x: -4, y: 1.2, z: 0 }, speed: 4 },
				{ kind: 'shut', at: { x: 4, y: 1.2, z: 0 }, speed: 3 }
			],
			ear
		);
		expect(w.sources).toHaveLength(2);
		expect(w.sources[0]!.buffer?.url).toContain('earth_door_open');
		expect(w.sources[1]!.buffer?.url).toContain('earth_door_close');
		expect(w.sources[0]!.started).toBe(true);
		// Left and right doorways pan to opposite sides and route to bus.out.
		expect(w.pans[0]!.pan.value * w.pans[1]!.pan.value).toBeLessThan(0);
		expect(w.pans.every((p) => p.to === w.out)).toBe(true);
		w.sources[0]!.onended!();
		expect(w.sources[0]!.disconnected).toBe(true);
		expect(w.gains[0]!.disconnected).toBe(true);
		expect(w.pans[0]!.disconnected).toBe(true);
	});

	it('plays one voice per kind when both leaves swing together, and nothing out of earshot', async () => {
		const w = world();
		w.audio.warm();
		await settle();

		w.audio.play(
			[
				{ kind: 'push', at: { x: 2, y: 1, z: 0 }, speed: 2 },
				{ kind: 'push', at: { x: 2, y: 1, z: 0 }, speed: 5 },
				{ kind: 'shut', at: { x: SWING_SOUND.far + 10, y: 1, z: 0 }, speed: 5 }
			],
			ear
		);
		expect(w.sources).toHaveLength(1);
		expect(w.sources[0]!.buffer?.url).toContain('earth_door_open');
	});
});
