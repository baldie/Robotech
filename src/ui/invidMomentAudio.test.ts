import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ear } from '../core/audio/intruder';
import { INVID_MOMENTS } from '../core/audio/invidMoments';
import { begin, patches, patchOf, rulesFor, world } from '../core/earth/flowers.checks';
import { royalAt } from '../core/earth/royal';
import type { Scout } from '../core/earth/scout';
import { at } from '../core/earth/scout.checks';
import { hands } from '../core/players/hands.checks';
import { placePilot } from '../core/onfoot/placePilot';
import { stepRun, type Run } from '../core/run';
import { createInvidMomentAudio, INVID_MOMENT_URLS } from './invidMomentAudio';
import { wireInvidMomentAudio } from './invidMomentAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

class FakeParam {
	value = 0;
	to: number | null = null;
	setValueAtTime(v: number) {
		this.value = v;
	}
	setTargetAtTime(v: number) {
		this.to = v;
	}
	cancelScheduledValues() {}
}
class FakeNode {
	connected: unknown[] = [];
	disconnected = false;
	gain = new FakeParam();
	pan = new FakeParam();
	connect(to: unknown) {
		this.connected.push(to);
		return to;
	}
	disconnect() {
		this.disconnected = true;
	}
}
class FakeSource extends FakeNode {
	buffer: { url: string } | null = null;
	loop = false;
	loopStart = 0;
	loopEnd = 0;
	playbackRate = new FakeParam();
	offset = 0;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(...[, offset = 0]: number[]) {
		this.offset = offset;
	}
	stop(when = 0) {
		this.stoppedAt = when;
	}
	get level() {
		return this.connected[0] as FakeNode;
	}
	get side() {
		return this.level.connected[0] as FakeNode;
	}
}
class FakeContext {
	state = 'running';
	currentTime = 1;
	sources: FakeSource[] = [];
	createGain = () => new FakeNode();
	createStereoPanner = () => new FakeNode();
	createBufferSource() {
		const s = new FakeSource();
		this.sources.push(s);
		return s;
	}
	decodeAudioData = (data: { url: string }) => Promise.resolve({ url: data.url });
}

const settle = () => vi.waitFor(() => new Promise((resolve) => setTimeout(resolve, 0)));
const ear = (x = 0): Ear => ({
	eye: { x, y: 2, z: 0 },
	target: { x, y: 2, z: 10 },
	up: { x: 0, y: 1, z: 0 }
});
const one = (id: number, x: number, more: object): Scout =>
	({ id, position: { x, y: 2, z: 0 }, health: { max: 1, left: 1 }, speed: 7, ...more }) as Scout;
const battloid = (id: number, x: number, act: string | null = null) =>
	one(id, x, { kind: 'royalCommand', royal: { phase: 'air', act: act && { kind: act } } });
const trooper = (id: number, x: number, phase = 'under') =>
	one(id, x, { kind: 'shockTrooper', trooper: { phase } });
const dead = (s: Scout): Scout => ({ ...s, health: { max: 1, left: 0 } });
const spot = (x: number) => ({ x, y: 2, z: 0 });

let ctx: FakeContext;
let out: FakeNode;
let outside: FakeNode;
let fetched: string[];
const engine = () => ({ bus: () => ({ ctx, out, outside }) }) as unknown as SoundWireDeps['engine'];
const live = () => ctx.sources.filter((s) => s.stoppedAt === null);
const urls = (of = ctx.sources) => of.map((s) => s.buffer!.url);

beforeEach(() => {
	ctx = new FakeContext();
	out = new FakeNode();
	outside = new FakeNode();
	fetched = [];
	vi.stubGlobal(
		'Audio',
		class {
			canPlayType = () => 'probably';
		}
	);
	vi.stubGlobal('fetch', (url: string) => {
		fetched.push(url);
		return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve({ url }) });
	});
});
afterEach(() => vi.unstubAllGlobals());

async function loaded(lowPower = false) {
	const audio = createInvidMomentAudio(engine(), { lowPower });
	audio.warm();
	await settle();
	return audio;
}

describe('createInvidMomentAudio (#3956)', () => {
	it('is ready once its clips have decoded, and plays nothing before', async () => {
		const audio = createInvidMomentAudio(engine());
		audio.warm();
		expect(audio.ready('burst')).toBe(false);
		audio.step({ breaks: [spot(5)] }, [], ear());
		audio.frame([battloid(1, 9)], ear());
		expect(ctx.sources).toHaveLength(0);
		await settle();
		for (const m of ['engine', 'dig', 'pods', 'burst', 'bigDown'] as const)
			expect(audio.ready(m), m).toBe(true);
		expect(fetched).toHaveLength(6);
	});

	it('the two bursts take turns, on the street outside, from the side it is on', async () => {
		const audio = await loaded();
		for (let k = 0; k < 4; k++) {
			audio.step({ breaks: [spot(30)] }, [], ear());
			ctx.sources.at(-1)!.onended!();
		}
		const { earth_trooper_burst_1: a, earth_trooper_burst_2: b } = INVID_MOMENT_URLS;
		expect(urls()).toEqual([a.ogg, b.ogg, a.ogg, b.ogg]);
		expect(ctx.sources[0]!.side.pan.value).toBeGreaterThan(0.3);
		expect(ctx.sources[0]!.side.connected).toEqual([outside]);
		expect(ctx.sources[0]!.side.disconnected).toBe(true);
	});

	it('several at once keep to their voices, the loudest of them', async () => {
		const audio = await loaded();
		audio.step({ bigDown: [spot(300), spot(200), spot(20), spot(500)] }, [], ear());
		expect(audio.sounding.bigDown).toBe(INVID_MOMENTS.bigDown.voices.desktop);
		expect(ctx.sources).toHaveLength(3);
		expect(ctx.sources[0]!.stoppedAt).not.toBeNull();
	});

	it('an engine goes on between its loop points, follows its Battloid, and stops when it dies', async () => {
		const audio = await loaded();
		audio.frame([battloid(1, 60)], ear());
		const [engineOn] = ctx.sources;
		expect(engineOn).toMatchObject({ loop: true, stoppedAt: null });
		expect(engineOn!.loopEnd - engineOn!.loopStart).toBeCloseTo(2.56, 3);
		expect(engineOn!.offset).toBeGreaterThanOrEqual(engineOn!.loopStart);
		expect(engineOn!.offset).toBeLessThan(engineOn!.loopEnd);
		const far = engineOn!.level.gain.to!;
		audio.frame([battloid(1, -10)], ear());
		expect(ctx.sources).toHaveLength(1);
		expect(engineOn!.level.gain.to!).toBeGreaterThan(far);
		expect(engineOn!.side.pan.to!).toBeLessThan(0);
		audio.frame([dead(battloid(1, -10))], ear());
		expect(engineOn!.level.gain.to).toBe(0);
		expect(engineOn!.stoppedAt).toBeGreaterThan(1);
		expect(audio.sounding.engine).toBe(0);
	});

	it('digging stops as the ground swells, and as its Trooper goes', async () => {
		const audio = await loaded();
		audio.frame([trooper(1, 10), trooper(2, 14), trooper(3, 18)], ear());
		expect(audio.sounding.dig).toBe(2);
		audio.frame([trooper(1, 10, 'swell')], ear());
		expect(audio.sounding.dig).toBe(0);
		expect(live()).toHaveLength(0);
	});

	it('the pods opening follow their own Battloid, and are cut as it is shot down or shuts them', async () => {
		const audio = await loaded();
		const others = battloid(8, 200);
		for (const after of [dead(battloid(4, 30, 'pods')), battloid(4, 30)]) {
			audio.step({ warns: [spot(30)] }, [others, battloid(4, 30, 'pods')], ear());
			const pods = ctx.sources.filter((s) => !s.loop).at(-1)!;
			audio.frame([others, battloid(4, -30, 'pods')], ear());
			expect(pods.side.pan.to!).toBeLessThan(0);
			expect(pods.stoppedAt).toBeNull();
			audio.frame([others, after], ear());
			expect(pods.stoppedAt).not.toBeNull();
		}
	});

	it('finds its Battloid from a warning raised above it, as core raises one (#4115)', async () => {
		const audio = await loaded();
		// Core puts the warning straight over the Battloid's feet, about 7.4 m up.
		const above = (s: Scout) => ({ ...s.position, y: s.position.y + 7.4 });
		const near = battloid(4, 30, 'pods');
		const next = battloid(5, 33, 'pods');
		audio.step({ warns: [above(near)] }, [next, near], ear());
		const pods = ctx.sources.filter((s) => !s.loop).at(-1)!;
		audio.frame([next, battloid(4, -30, 'pods')], ear());
		expect(pods.side.pan.to!).toBeLessThan(0);
		audio.frame([next, dead(battloid(4, -30, 'pods'))], ear());
		expect(pods.stoppedAt).not.toBeNull();
	});

	it("follows its Battloid from a warning core's own step raised (#4115)", async () => {
		const audio = await loaded();
		const rules = rulesFor('&bigger=waves&flowershelter=off');
		const { x, z } = patchOf('street');
		const [pilot, spot0] = [at(x, z, 0), at(x, z - 28, 0)];
		const make = (id: number, off: number): Scout => {
			const r = royalAt(world, { x: spot0.x + off, z: spot0.z }, 0, id, 2.2, 'green');
			return {
				...r,
				royal: {
					...r.royal!,
					roused: { ms: 5000, quietMs: 0 },
					rest: { point: 0, gun: 60_000, pods: 0 }
				},
				alert: { ...r.alert, state: 'spotted', sees: true, at: pilot, seeMs: 900 }
			};
		};
		let run: Run = {
			...placePilot({ ...begin(rules), clock: 400_000 }, rules, pilot, 0),
			scouts: [make(50, 0), make(51, 3)],
			flowers: { torn: patches.map(() => null) }
		};
		const list = () => run.scouts ?? [];
		let warned: { x: number; y: number; z: number } | undefined;
		for (let t = 0; t < 600 && !warned; t++) {
			const step = stepRun(run, hands(), rules);
			run = step.run;
			warned = step.scouts?.warns?.[0];
			if (warned) audio.step({ warns: [warned] }, list(), ear());
		}
		expect(warned).toBeDefined();
		const pods = ctx.sources.filter((src) => !src.loop).at(-1)!;
		const mine = list()
			.filter((sc) => sc.royal?.act?.kind === 'pods')
			.sort(
				(a, b) =>
					Math.hypot(a.position.x - warned!.x, a.position.z - warned!.z) -
					Math.hypot(b.position.x - warned!.x, b.position.z - warned!.z)
			)[0]!;
		const gone = (s: Scout): Scout => ({
			...s,
			position: { ...s.position, x: s.position.x - 500 }
		});
		audio.frame(
			list().map((sc) => (sc.id === mine.id ? gone(sc) : sc)),
			ear()
		);
		expect(pods.side.pan.to!).toBeLessThan(0);
		expect(pods.stoppedAt).toBeNull();
		audio.frame(
			list().map((sc) => (sc.id === mine.id ? { ...sc, health: { max: 1, left: 0 } } : sc)),
			ear()
		);
		expect(pods.stoppedAt).not.toBeNull();
	});

	it('lets go of everything on stop, and starts again after', async () => {
		const audio = await loaded();
		audio.step({ breaks: [spot(5)], bigDown: [spot(5)] }, [], ear());
		audio.frame([battloid(1, 9), trooper(2, 9)], ear());
		expect(live()).toHaveLength(4);
		audio.stop();
		expect(live()).toHaveLength(0);
		expect(Object.values(audio.sounding)).toEqual([0, 0, 0, 0, 0]);
		audio.frame([battloid(1, 9)], ear());
		expect(audio.sounding.engine).toBe(1);
	});
});

describe('wireInvidMomentAudio (#3956)', () => {
	const RULES = { scouts: { troopers: {} } };
	const wire = (onEarth = true) =>
		wireInvidMomentAudio({ engine: engine(), search: '', onEarth, lowPower: () => false });
	const frame = (scouts: Scout[], over: object = {}, run: object = {}) =>
		({
			run: { scouts, death: { mia: false }, ...run },
			rules: RULES,
			ear: ear(),
			paused: false,
			frozen: false,
			ended: null,
			...over
		}) as unknown as SoundFrameCtx;
	const step = (scouts: object) =>
		({ step: { scouts }, run: { scouts: [] }, ear: ear() }) as unknown as SoundStepCtx;
	const ready = async (w: ReturnType<typeof wire>) => {
		w.frame!(frame([]));
		await vi.dynamicImportSettled();
		await settle();
	};

	it('fetches nothing off Earth, or with none of the bigger Invid to come', async () => {
		const away = wire(false);
		expect(away.frame).toBeUndefined();
		expect(away.plays('burst')).toBe(false);
		wire().frame!(frame([], { rules: { scouts: {} } }));
		await vi.dynamicImportSettled();
		expect(fetched).toHaveLength(0);
	});

	it('leaves a moment to its stand-in until its clip is there, then plays it', async () => {
		const w = wire();
		expect(w.plays('burst')).toBe(false);
		w.step!(step({ breaks: [spot(5)] }));
		await ready(w);
		expect(ctx.sources).toHaveLength(0);
		expect(w.plays('burst')).toBe(true);
		w.step!(step({ breaks: [spot(5)] }));
		expect(ctx.sources).toHaveLength(1);
	});

	it.each([
		['paused', { paused: true }, {}],
		['the end', { ended: 0 }, {}],
		['End run in endless', {}, { waves: { over: 'quit' } }]
	])('falls silent on %s, and goes on after', async (_, over, run) => {
		const w = wire();
		await ready(w);
		w.frame!(frame([trooper(1, 9)]));
		expect(live()).toHaveLength(1);
		w.frame!(frame([trooper(1, 9)], over, run));
		expect(live()).toHaveLength(0);
		w.frame!(frame([trooper(1, 9)]));
		expect(live()).toHaveLength(1);
		w.reset!();
		expect(live()).toHaveLength(0);
	});

	it('goes on for one who is down and watches a teammate, whose fight runs on (#3032)', async () => {
		const w = wire();
		await ready(w);
		w.frame!(frame([trooper(1, 9)], {}, { death: { mia: true } }));
		expect(live()).toHaveLength(1);
	});

	it("a kill's hit-stop, which holds the picture and not the game, cuts nothing", async () => {
		const w = wire();
		await ready(w);
		w.step!(step({ bigDown: [spot(20)] }));
		w.frame!(frame([trooper(1, 9)], { frozen: true }));
		expect(live()).toHaveLength(2);
	});
});
