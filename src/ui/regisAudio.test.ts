import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ear } from '../core/audio/intruder';
import { regisFalloff, regisGain, REGIS_VOICE, type RegisClip } from '../core/audio/regisVoice';
import type { RegisSaid } from '../core/earth/regis';
import { cueOf, REGIS_WORDS, type RegisMoment } from '../core/earth/regisLines';
import { createRegisAudio, REGIS_URLS } from './regisAudio';

class Param {
	value = 1;
	ramps: [number, number][] = [];
	target: number | null = null;
	setValueAtTime() {}
	cancelScheduledValues() {}
	linearRampToValueAtTime(v: number, t: number) {
		this.ramps.push([v, t]);
	}
	setTargetAtTime(v: number) {
		this.target = v;
	}
}
class Node {
	to: Node[] = [];
	gain = new Param();
	pan = new Param();
	connect(to: Node) {
		this.to.push(to);
	}
	disconnect() {
		this.to = [];
	}
}
class Source extends Node {
	buffer: { url: string } | null = null;
	started: [number, number] | null = null;
	stopped: number | null = null;
	onended: (() => void) | null = null;
	start(t: number, offset = 0) {
		this.started = [t, offset];
	}
	stop(t: number) {
		this.stopped = t;
	}
}

const ear: Ear = {
	eye: { x: 0, y: 0, z: 0 },
	target: { x: 0, y: 0, z: 1 },
	up: { x: 0, y: 1, z: 0 }
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const starts = (moment: RegisMoment, x = 0): RegisSaid => ({
	...{ kind: 'starts', who: 4, what: 'soldier', at: { x, y: 0, z: 5 }, moment, line: 0 },
	lastsMs: cueOf(moment).lines[0]!.ms
});
const clipOf = (moment: RegisMoment) => cueOf(moment).lines[0]!.clip as RegisClip;
const cut = (why: 'down' | 'urgent'): RegisSaid => ({ ...starts('idle'), kind: 'cut', why });

describe('createRegisAudio (#3917)', () => {
	const [out, outside, own] = [new Node(), new Node(), new Node()];
	const [voice, lastWord] = [new Node(), new Node()];
	let sources: Source[];
	let fetched: string[];
	let audios: number;
	let vorbis: string;
	let missing: string;
	const ctx = {
		state: 'running',
		currentTime: 0,
		createGain: () => new Node(),
		createStereoPanner: () => new Node(),
		createBufferSource() {
			const s = new Source();
			sources.push(s);
			return s;
		},
		decodeAudioData: vi.fn((data: ArrayBuffer) =>
			Promise.resolve({ url: new TextDecoder().decode(data) })
		)
	};
	const bus = { ctx, out, outside, own, voice, lastWord };
	const make = (there = true) => createRegisAudio({ bus: () => (there ? (bus as never) : null) });
	const warmed = async () => {
		const audio = make();
		audio.warm();
		await vi.waitFor(() => expect(fetched).toHaveLength(71));
		await settle();
		return audio;
	};
	it('fetches the opening’s order with no press to play yet, and says when it is in (#4500)', async () => {
		await make(false).warm(true);
		// Her cry as they all turn (#4505) comes after it, and nothing waits for that.
		expect(fetched[0]).toContain('regis_lost_2');
		expect(fetched.length).toBeLessThanOrEqual(2);
	});

	it('fetches the opening’s two lines alone (#4330, #4505), then the rest once', async () => {
		const audio = make();
		audio.warm(true);
		audio.warm(true);
		await settle();
		expect(fetched).toHaveLength(2);
		expect(fetched[0]).toContain('regis_lost_2');
		expect(fetched[1]).toContain('regis_decoy_1');
		audio.warm();
		await vi.waitFor(() => expect(fetched).toHaveLength(71));
		expect(new Set(fetched).size).toBe(71);
	});

	it('makes no Audio element when warm() or warm(true) has nothing left to fetch (#4543)', async () => {
		const opening = make();
		await opening.warm(true);
		await settle();
		audios = 0;
		await opening.warm(true);
		await settle();
		expect(audios).toBe(0);

		const audio = make();
		const first = audio.warm();
		audios = 0;
		await audio.warm();
		await audio.warm(true);
		expect(audios).toBe(0);
		await first;
		await audio.warm();
		await audio.warm(true);
		await settle();
		expect(audios).toBe(0);
	});

	/** What a source ends up playing into. */
	const into = (s: Source): Node => {
		let n: Node = s;
		while (n.to[0]) n = n.to[0];
		return n;
	};
	const nodesOf = (s: Source) => ({
		env: s.to[0]!,
		level: s.to[0]!.to[0]!,
		pan: s.to[0]!.to[0]!.to[0]!
	});

	beforeEach(() => {
		sources = [];
		fetched = [];
		audios = 0;
		vorbis = 'probably';
		missing = '-';
		ctx.currentTime = 0;
		ctx.state = 'running';
		ctx.decodeAudioData.mockClear();
		vi.stubGlobal(
			'Audio',
			class {
				constructor() {
					audios++;
				}
				canPlayType() {
					return vorbis;
				}
			}
		);
		vi.stubGlobal('fetch', async (url: string) => {
			fetched.push(url);
			const ok = !url.includes(missing);
			return { ok, status: 404, arrayBuffer: async () => new TextEncoder().encode(url).buffer };
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('knows both files of every line', () => {
		for (const { clip } of REGIS_WORDS) {
			const { ogg, aac } = REGIS_URLS[clip as RegisClip];
			expect(ogg).toContain(`${clip}.ogg`);
			expect(aac).toContain(`${clip}.m4a`);
		}
	});

	it('fetches nothing without a bus, then every line once, and decodes none till it is said', async () => {
		make(false).warm();
		await settle();
		expect(fetched).toEqual([]);
		const audio = await warmed();
		audio.warm();
		await settle();
		expect(new Set(fetched).size).toBe(71);
		expect(fetched).toHaveLength(71);
		// The most pressing first.
		expect(fetched[1]).toBe(REGIS_URLS[clipOf('fallen')].ogg);
		expect(fetched.at(-1)).toBe(REGIS_URLS[clipOf('idle')].ogg);
		expect(ctx.decodeAudioData).not.toHaveBeenCalled();
	});

	it('takes the other file where one is missing, and is silent with neither', async () => {
		vorbis = '';
		missing = `${clipOf('control')}.m4a`;
		const audio = make();
		audio.warm();
		await vi.waitFor(() => expect(fetched).toHaveLength(72));
		await settle();
		audio.step([starts('control')], ear);
		await settle();
		expect(sources[0]!.buffer!.url).toContain(`${clipOf('control')}.ogg`);

		fetched = [];
		missing = clipOf('control');
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const other = make();
		other.warm();
		await vi.waitFor(() => expect(fetched).toHaveLength(72));
		await settle();
		other.step([starts('control')], ear);
		await settle();
		expect(sources).toHaveLength(1);
		expect(warn).toHaveBeenCalled();
	});

	it('says a line from the Invid she is in, past the walls (#4164), and follows it', async () => {
		const audio = await warmed();
		audio.step([starts('spotted', 30)], ear);
		await settle();
		const [s] = sources as [Source];
		expect(s.buffer!.url).toBe(REGIS_URLS[clipOf('spotted')].ogg);
		expect(s.started).toEqual([0, 0]);
		expect(into(s)).toBe(voice);
		const { level, pan } = nodesOf(s);
		const gain = regisGain(clipOf('spotted'));
		expect(level.gain.value).toBeCloseTo(gain * regisFalloff(Math.hypot(30, 5)));
		expect(pan.pan.value).toBeGreaterThan(0.5);
		audio.frame((who) => (who === 4 ? { x: -90, y: 0, z: 0 } : undefined), ear, false);
		expect(level.gain.target).toBeCloseTo(gain * regisFalloff(90));
		expect(pan.pan.target).toBeLessThan(-0.5);
		// Gone from the world, it stays where it was.
		audio.frame(() => undefined, ear, false);
		expect(level.gain.target).toBeCloseTo(gain * regisFalloff(90));
		expect(audio.heard).toEqual({ plays: 1, clip: clipOf('spotted') });
	});

	it('stops at once when cut short, and one after another is all there is', async () => {
		const audio = await warmed();
		audio.step([starts('idle')], ear);
		await settle();
		ctx.currentTime = 1;
		audio.step([cut('urgent'), starts('spotted')], ear);
		await settle();
		expect(sources).toHaveLength(2);
		expect(sources[0]!.stopped).toBeCloseTo(1 + REGIS_VOICE.cutS);
		expect(sources[1]!.stopped).toBeNull();
		audio.step([cut('down')], ear);
		expect(sources[1]!.stopped).toBeCloseTo(1 + REGIS_VOICE.cutS);
		// Cut before it was decoded, it is never heard.
		audio.step([starts('idle')], ear);
		audio.step([cut('down')], ear);
		await settle();
		expect(sources).toHaveLength(2);
	});

	it('lets a line that is over ring out', async () => {
		const audio = await warmed();
		audio.step([starts('idle')], ear);
		await settle();
		audio.step([{ ...starts('idle'), kind: 'over' }], ear);
		expect(sources[0]!.stopped).toBeNull();
	});

	it('holds a line while paused and takes it up where it was, once', async () => {
		const audio = await warmed();
		const at = () => ({ x: 0, y: 0, z: 5 });
		audio.step([starts('fallen')], ear);
		await settle();
		// Past the hush a death puts on the rest.
		expect(into(sources[0]!)).toBe(lastWord);
		ctx.currentTime = 0.75;
		audio.frame(at, ear, true);
		expect(sources[0]!.stopped).toBeCloseTo(0.75 + REGIS_VOICE.cutS);
		sources[0]!.onended!();
		ctx.currentTime = 9;
		audio.frame(at, ear, true);
		expect(sources).toHaveLength(1);
		audio.frame(at, ear, false);
		expect(sources[1]!.started).toEqual([9, 0.75]);
		sources[1]!.onended!();
		audio.frame(at, ear, true);
		audio.frame(at, ear, false);
		expect(sources).toHaveLength(2);
	});

	describe('all else under her (#4164)', () => {
		const { level, holdS } = REGIS_VOICE.duck;
		const near = () => ({ x: 0, y: 0, z: 5 });

		it('is down while she speaks and a moment after, and up again', async () => {
			const audio = await warmed();
			expect(audio.duck).toBe(1);
			audio.step([starts('spotted')], ear);
			// Not for a line there is no sound of yet.
			expect(audio.duck).toBe(1);
			await settle();
			expect(audio.duck).toBe(level);
			ctx.currentTime = 2;
			sources[0]!.onended!();
			expect(audio.duck).toBe(level);
			ctx.currentTime = 2 + holdS + 0.01;
			expect(audio.duck).toBe(1);
		});

		it('stays down from one line to the next at once', async () => {
			const audio = await warmed();
			audio.step([starts('idle')], ear);
			await settle();
			ctx.currentTime = 1;
			audio.step([cut('urgent'), starts('spotted')], ear);
			expect(audio.duck).toBe(level);
			ctx.currentTime = 1.05;
			await settle();
			expect(sources).toHaveLength(2);
			expect(audio.duck).toBe(level);
		});

		it('is not hushed for one too far off, paused, nor for a run that is over', async () => {
			const audio = await warmed();
			audio.step([starts('spotted')], ear);
			await settle();
			audio.frame(() => ({ x: 0, y: 0, z: REGIS_VOICE.far }), ear, false);
			expect(audio.duck).toBe(1);
			audio.frame(near, ear, false);
			expect(audio.duck).toBe(level);
			audio.frame(near, ear, true);
			expect(audio.duck).toBe(1);
			audio.frame(near, ear, false);
			expect(audio.duck).toBe(level);
			audio.stop();
			expect(audio.duck).toBe(1);
		});
	});

	it('says nothing while the sound is held, nor after a stop', async () => {
		const audio = await warmed();
		ctx.state = 'suspended';
		audio.step([starts('spotted')], ear);
		await settle();
		expect(sources).toHaveLength(0);
		ctx.state = 'running';
		audio.step([starts('spotted')], ear);
		await settle();
		audio.stop();
		expect(sources[0]!.stopped).not.toBeNull();
		audio.frame(() => undefined, ear, false);
		expect(sources).toHaveLength(1);
	});
});
