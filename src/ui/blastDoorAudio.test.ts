import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlastDoorAudio } from './blastDoorAudio';
import { BLAST_DOORS, blastGain } from '../core/audio/blastDoors';
import { DOORS, stepDoors } from '../core/arrival/doors';

class Param {
	value = 0;
	events: [string, number, number][] = [];
	setValueAtTime(v: number, t: number) {
		this.events.push(['set', v, t]);
	}
	linearRampToValueAtTime(v: number, t: number) {
		this.events.push(['ramp', v, t]);
	}
	setTargetAtTime(v: number, t: number) {
		this.events.push(['target', v, t]);
	}
	cancelScheduledValues(t: number) {
		this.events.push(['cancel', 0, t]);
	}
}
class Node {
	to: unknown = null;
	connect(to: unknown) {
		this.to = to;
		return to;
	}
	disconnect() {
		this.to = null;
	}
}
class Gain extends Node {
	gain = new Param();
}
class Pan extends Node {
	pan = new Param();
}
class Source extends Node {
	buffer: unknown = null;
	startedAt: [number, number] | null = null;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(t: number, offset: number) {
		this.startedAt = [t, offset];
	}
	stop(t: number) {
		this.stoppedAt = t;
	}
}

function world({ on = true }: { on?: boolean } = {}) {
	const out = new Node();
	const sources: Source[] = [];
	const gains: Gain[] = [];
	const pans: Pan[] = [];
	const ctx = {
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
		decodeAudioData: (data: unknown) => Promise.resolve({ data })
	};
	const audio = createBlastDoorAudio({ bus: () => ({ ctx, out }) as never }, { on });
	return { audio, ctx, out, sources, gains, pans };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const doorway = { x: 0, y: 30, z: 0 };
/** The camera 100 m off, looking along +z with the doors to its right. */
const ear = {
	eye: { x: -100, y: 30, z: 0 },
	target: { x: -100, y: 30, z: 1 },
	up: { x: 0, y: 1, z: 0 }
};

let fetched: string[] = [];
beforeEach(() => {
	fetched = [];
	vi.stubGlobal(
		'fetch',
		vi.fn((url: string) => {
			fetched.push(url);
			return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) });
		})
	);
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

/** Drives the doors toward `want` for `ms`, a frame at a time, on the context's clock. */
function drive(w: ReturnType<typeof world>, state: { open: number }, want: boolean, ms: number) {
	for (let t = 0; t < ms; t += 16) {
		state.open = stepDoors(state.open, want, 16);
		w.ctx.currentTime += 0.016;
		w.audio.frame(state.open, doorway, ear);
	}
}

describe('createBlastDoorAudio (#658)', () => {
	it('plays one voice per opening, from just before the grind, positioned at the doors', async () => {
		const w = world();
		const doors = { open: 0 };
		w.audio.frame(0, doorway, ear);
		await settle();
		drive(w, doors, true, DOORS.openMs + 500);
		expect(w.sources).toHaveLength(1);
		const [source] = w.sources;
		expect(source!.startedAt![1]).toBeCloseTo(BLAST_DOORS.offsetS, 9);
		// Envelope, level, pan, then the bus: the hush and mute sit on the bus's master.
		const [envelope, level] = w.gains;
		expect(source!.to).toBe(envelope);
		expect(envelope!.to).toBe(level);
		expect(level!.to).toBe(w.pans[0]);
		expect(w.pans[0]!.to).toBe(w.out);
		expect(level!.gain.value).toBeCloseTo(blastGain(100), 2);
		expect(w.pans[0]!.pan.value).toBeGreaterThan(0);
		// Held through the doors' travel, then faded to nothing.
		const ramps = envelope!.gain.events.filter(([k]) => k === 'ramp');
		expect(ramps.at(-1)![1]).toBe(0);
		const t0 = source!.startedAt![0];
		expect(ramps.at(-1)![2] - t0).toBeCloseTo(BLAST_DOORS.holdS + BLAST_DOORS.fadeS, 6);
	});

	it('is silent on closing, and plays again for the next opening', async () => {
		const w = world();
		const doors = { open: 0 };
		w.audio.frame(0, doorway, ear);
		await settle();
		drive(w, doors, true, DOORS.openMs + 200);
		drive(w, doors, false, DOORS.closeMs + 200);
		expect(w.sources).toHaveLength(1);
		drive(w, doors, true, DOORS.openMs + 200);
		expect(w.sources).toHaveLength(2);
	});

	it('cuts the sound when the doors turn back before they are open', async () => {
		const w = world();
		const doors = { open: 0 };
		w.audio.frame(0, doorway, ear);
		await settle();
		drive(w, doors, true, DOORS.openMs / 2);
		const before = w.ctx.currentTime;
		drive(w, doors, false, 32);
		const stop = w.sources[0]!.stoppedAt!;
		expect(stop).toBeLessThan(before + BLAST_DOORS.cutS + 0.05);
	});

	it('plays an opening cued before the file was decoded, if the file is soon back', async () => {
		const w = world();
		w.audio.frame(1, doorway, ear); // the doors snap open under the arrival's black
		expect(w.sources).toHaveLength(0);
		await settle();
		w.ctx.currentTime += 0.1;
		w.audio.frame(1, doorway, ear);
		expect(w.sources).toHaveLength(1);
		expect(w.sources[0]!.startedAt![1]).toBeCloseTo(BLAST_DOORS.offsetS + 0.1, 6);
	});

	it('with ?doorsfx=off, fetches nothing and plays nothing', async () => {
		const w = world({ on: false });
		const doors = { open: 0 };
		w.audio.frame(0, doorway, ear);
		await settle();
		drive(w, doors, true, DOORS.openMs + 200);
		expect(fetched).toEqual([]);
		expect(w.sources).toHaveLength(0);
	});
});
