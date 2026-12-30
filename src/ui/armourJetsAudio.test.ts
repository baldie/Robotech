import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import loops from '../../assets/audio/sfx/loops.json';
import { ARMOUR_JETS, ARMOUR_JUMP_CLIPS } from '../core/audio/armourJets';
import { createArmourJetsAudio } from './armourJetsAudio';

class Param {
	value = 0;
	target = NaN;
	setValueAtTime(v: number) {
		this.value = v;
	}
	linearRampToValueAtTime(v: number) {
		this.target = v;
	}
	setTargetAtTime(v: number) {
		this.target = v;
	}
	cancelScheduledValues() {}
}
class Node {
	to: unknown = null;
	connect(to: unknown) {
		this.to = to;
	}
	disconnect() {
		this.to = null;
	}
}
class Gain extends Node {
	gain = new Param();
}
class Source extends Node {
	buffer: unknown = null;
	loop = false;
	loopStart = 0;
	loopEnd = 0;
	started: [number, number?] | null = null;
	stopped = false;
	onended: (() => void) | null = null;
	start(when: number, offset?: number) {
		this.started = offset === undefined ? [when] : [when, offset];
	}
	stop() {
		this.stopped = true;
	}
}

function world() {
	const sources: Source[] = [];
	const gains: Gain[] = [];
	const [out, outside] = [new Node(), new Node()];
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
		decodeAudioData: (buf: unknown) => Promise.resolve({ buf })
	};
	const audio = createArmourJetsAudio({ bus: () => ({ ctx, out, outside }) as never });
	return { audio, ctx, sources, gains, out, live: () => sources.filter((s) => !s.stopped) };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const asked = vi.fn((url: string) =>
	Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) })
);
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

describe('createArmourJetsAudio (#3449)', () => {
	it('fetches nothing while idle until warmed, gliding, or jumping', () => {
		const w = world();
		w.audio.frame(0, 0);
		expect(asked).not.toHaveBeenCalled();
		w.audio.warm();
		expect(asked).toHaveBeenCalledTimes(3);
	});

	it('loops David’s glide file inside its guards on the player bus and fades out on stop', async () => {
		const w = world();
		w.audio.warm();
		await settle();
		w.audio.frame(0.5, 0);
		expect(w.audio.gliding).toBe(true);
		expect(w.sources).toHaveLength(1);
		const [src] = w.sources;
		const { start, end } = loops.earth_armour_jets_loop;
		expect([src!.loop, src!.loopStart, src!.loopEnd]).toEqual([true, start, end]);
		expect(src!.started).toEqual([0, start]);
		// Routed to the player's own bus (out), not behind indoor walls (outside).
		const gainNode = src!.to as Gain;
		const lifeNode = gainNode.to as Gain;
		expect(lifeNode.to).toBe(w.out);
		expect(gainNode.gain.value).toBeCloseTo(0.5, 6);
		expect(lifeNode.gain.target).toBe(1);

		// Subsequent frame updates track speed without starting another source.
		w.audio.frame(0.25, 0);
		expect(w.sources).toHaveLength(1);
		expect(gainNode.gain.target).toBeCloseTo(0.25, 6);

		// Zero gain fades out and stops cleanly.
		w.audio.frame(0, 0);
		expect(w.audio.gliding).toBe(false);
		expect(lifeNode.gain.target).toBe(0);
		expect(w.live()).toHaveLength(0);
	});

	it('plays David’s jump one-shot on the player bus at target gain and cuts a prior tail on re-jump', async () => {
		const w = world();
		w.audio.warm();
		await settle();
		w.audio.jump(10);
		expect(w.sources).toHaveLength(1);
		const first = w.sources[0]!;
		expect(first.loop).toBe(false);
		expect(first.started).toEqual([0]);
		const gainNode = first.to as Gain;
		expect(gainNode.to).toBe(w.out);
		expect(gainNode.gain.value).toBeCloseTo(
			10 ** ((ARMOUR_JETS.lufs.jump - ARMOUR_JUMP_CLIPS.earth_armour_jump.lufs) / 20),
			6
		);

		w.ctx.currentTime = 0.6;
		w.audio.jump(46);
		expect(first.stopped).toBe(true);
		expect(w.sources).toHaveLength(2);
		expect(w.live()).toHaveLength(1);
	});

	it('burns on the afterburner loop while the thrusters push, beside the kick, and dies when they stop', async () => {
		const w = world();
		w.audio.warm();
		await settle();
		w.audio.jump(10);
		w.audio.frame(0, 0.4);
		w.audio.frame(0, 0.4);
		expect([w.audio.burning, w.audio.gliding]).toEqual([true, false]);
		expect(w.live()).toHaveLength(2);
		const src = w.sources[1]!;
		const { start, end } = loops.afterburner_loop;
		expect([src.loop, src.loopStart, src.loopEnd]).toEqual([true, start, end]);
		const life = (src.to as Gain).to as Gain;
		expect(life.to).toBe(w.out);
		w.audio.frame(0, 0);
		expect(w.audio.burning).toBe(false);
		expect(life.gain.target).toBe(0);
		// The kick rings on.
		expect(w.live()).toEqual([w.sources[0]]);
	});

	it('starts nothing when the audio context is suspended', async () => {
		const w = world();
		w.audio.warm();
		await settle();
		w.ctx.state = 'suspended';
		w.audio.frame(0.6, 0.4);
		w.audio.jump(5);
		expect(w.sources).toHaveLength(0);
		expect(w.audio.gliding).toBe(false);
	});
});
