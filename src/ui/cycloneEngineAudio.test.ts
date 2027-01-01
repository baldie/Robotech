import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import points from '../../assets/audio/sfx/loops.json';
import { ENGINE_OFF, type EngineHeard } from '../core/audio/cycloneEngine';
import type { TramEar } from '../core/audio/tram';
import { createCycloneEngineAudio } from './cycloneEngineAudio';

class Param {
	value = 1;
	setTargetAtTime(value: number) {
		this.value = value;
	}
}
class Node {
	gain = new Param();
	pan = new Param();
	playbackRate = new Param();
	to: Node | null = null;
	connect(to: Node) {
		this.to = to;
	}
	disconnect() {
		this.to = null;
	}
}
class Source extends Node {
	buffer: { url: string; duration: number } | null = null;
	loop = false;
	loopStart = 0;
	loopEnd = 0;
	offset = 0;
	stopped = false;
	onended: (() => void) | null = null;
	start(_at: number, offset: number) {
		this.offset = offset;
	}
	stop() {
		this.stopped = true;
		this.onended?.();
	}
}

/** The sound with its files in, and what plays. */
async function world() {
	const sources: Source[] = [];
	const levels: Node[] = [];
	const pans: Node[] = [];
	const ctx = {
		currentTime: 1,
		createBufferSource: () => {
			const s = new Source();
			sources.push(s);
			return s;
		},
		createGain: () => {
			const g = new Node();
			levels.push(g);
			return g;
		},
		createStereoPanner: () => {
			const p = new Node();
			pans.push(p);
			return p;
		},
		decodeAudioData: (url: string) =>
			Promise.resolve({ url, duration: /start|rev/.test(url) ? 2 : 9 })
	};
	const out = new Node();
	const audio = createCycloneEngineAudio({ bus: () => ({ ctx, out }) as never });
	audio.warm();
	await new Promise((r) => setTimeout(r, 0));
	const run = (seconds: number, heard: Parameters<typeof audio.frame>[0]) => {
		for (let i = 0; i < Math.round(seconds * 60); i++) {
			ctx.currentTime += 1 / 60;
			audio.frame(heard);
		}
	};
	const name = (s: Source) => /cyclone_\w+/.exec(s.buffer!.url)![0];
	const live = () => sources.filter((s) => !s.stopped);
	return {
		audio,
		run,
		sources,
		pans,
		live,
		names: () => live().map(name).sort(),
		named: (n: string) => sources.filter((s) => name(s) === n),
		/** Everything joined to anything still. */
		joined: () => [...sources, ...levels, ...pans].filter((n) => n.to)
	};
}
const ON: EngineHeard = { ...ENGINE_OFF, engine: 'on' };
const FAST: EngineHeard = { ...ON, speed: 1.6, boost: 1 };
/** Looking down +z: +x is on the right. */
const ear: TramEar = {
	eye: { x: 0, y: 1, z: 0 },
	target: { x: 0, y: 1, z: 1 },
	up: { x: 0, y: 1, z: 0 }
};

beforeEach(() => {
	vi.stubGlobal('fetch', (url: string) =>
		Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) })
	);
	vi.stubGlobal(
		'Audio',
		class {
			canPlayType = () => 'probably';
		}
	);
});
afterEach(() => vi.unstubAllGlobals());

describe("David's Cyclone engine, played (#4284)", () => {
	it('starts, idles, rides and boosts on his files, each looped inside its guards', async () => {
		const w = await world();
		w.run(0.1, { engine: ENGINE_OFF });
		expect(w.sources).toHaveLength(0);
		w.run(0.1, { engine: ON });
		expect(w.names()).toEqual(['cyclone_start']);
		w.run(3, { engine: ON });
		expect(w.names()).toEqual(['cyclone_idle']);
		w.run(3, { engine: { ...ON, speed: 1 } });
		expect(w.names()).toEqual(['cyclone_ride_loop']);
		w.run(3, { engine: FAST });
		expect(w.names()).toContain('cyclone_boost_loop');
		for (const clip of ['cyclone_idle', 'cyclone_ride_loop', 'cyclone_boost_loop'] as const) {
			const [s] = w.named(clip);
			expect([s!.loop, s!.loopStart, s!.loopEnd]).toEqual([
				true,
				points[clip].start,
				points[clip].end
			]);
		}
		expect(w.named('cyclone_start')).toHaveLength(1);
	});

	it('leaves nothing playing or joined after they get off', async () => {
		const w = await world();
		w.run(0.1, { engine: ENGINE_OFF });
		w.run(3, { engine: ON });
		w.run(0.5, { engine: ENGINE_OFF });
		expect(w.audio.sounding).toEqual({ engine: false, loose: false });
		expect(w.live()).toHaveLength(0);
		expect(w.joined()).toHaveLength(0);
	});

	it('holds its place while paused, and picks a one-shot up part way', async () => {
		const w = await world();
		w.run(0.1, { engine: ENGINE_OFF });
		w.run(0.5, { engine: ON });
		w.run(20, null);
		expect(w.live()).toHaveLength(0);
		expect(w.audio.sounding.engine).toBe(true);
		w.run(0.05, { engine: ON });
		const again = w.named('cyclone_start').at(-1)!;
		expect(again.stopped).toBe(false);
		expect(again.offset).toBeCloseTo(0.5, 1);
	});

	it('revs once a call, and never plays a finished one-shot again', async () => {
		const w = await world();
		w.run(1, { engine: ON });
		w.audio.rev();
		w.run(1.8, { engine: ON });
		const [rev] = w.named('cyclone_rev');
		expect(rev!.offset).toBeLessThan(0.05);
		// The file runs out by itself a moment before core has done with it.
		rev!.stop();
		w.run(3, { engine: ON });
		expect(w.named('cyclone_rev')).toHaveLength(1);
		w.audio.rev();
		w.run(0.1, { engine: ON });
		expect(w.named('cyclone_rev')).toHaveLength(2);
	});

	it('tries an empty tank and gives up', async () => {
		const w = await world();
		const dry: EngineHeard = { ...ENGINE_OFF, engine: 'dying' };
		w.run(0.1, { engine: ENGINE_OFF });
		w.audio.fail();
		w.run(0.3, { engine: dry });
		expect(w.names()).toEqual(['cyclone_start']);
		w.run(1, { engine: dry });
		expect(w.live()).toHaveLength(0);
		expect(w.audio.sounding.engine).toBe(false);
	});

	it('goes on under a bike they jumped off, from where it rolls, without starting again (#3816)', async () => {
		const w = await world();
		w.run(2, { engine: FAST });
		const before = w.sources.length;
		const rolling = (x: number) => ({
			engine: ENGINE_OFF,
			loose: [{ at: { x, y: 0, z: 0 }, engine: { ...ON, speed: 1 } }],
			ear
		});
		w.run(0.1, rolling(30));
		expect(w.audio.sounding).toEqual({ engine: false, loose: true });
		expect(w.sources.slice(before).map((s) => s.buffer!.url)).not.toContain(
			expect.stringContaining('cyclone_start')
		);
		expect(w.named('cyclone_start')).toHaveLength(0);
		expect(w.pans[0]!.pan.value).toBeGreaterThan(0);
		w.run(4, { engine: ENGINE_OFF, loose: [], ear });
		expect(w.audio.sounding.loose).toBe(false);
		expect(w.joined()).toHaveLength(0);
	});

	it('is cut at once when the run ends, whatever sounds', async () => {
		const w = await world();
		w.run(1, { engine: FAST });
		w.audio.rev();
		w.run(0.1, { engine: FAST });
		w.audio.stop();
		expect(w.live()).toHaveLength(0);
		expect(w.joined()).toHaveLength(0);
	});
});
