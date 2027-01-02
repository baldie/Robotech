// The hangar's sounds (#4362, #4493): what is heard of each thing told, that it all
// ends, and David's cloth in a real run, through the page's own wiring.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Ear } from '../core/audio/intruder';
import { JET_CLOTH_CLIP, JET_CLOTH_LUFS, jetClothGain } from '../core/audio/jetCloth';
import { besideJet, end, fly, rulesOf, type Plan } from '../core/earth/alphaFlight.checks';
import { ALPHA_HANGAR, coveredHangar, type HangarTold } from '../core/earth/alphaHangar';
import { spotFrom } from '../core/earth/garage';
import { HOLDS } from '../core/hold/hold';
import { STEP_MS } from '../core/loop';
import type { Run } from '../core/run';
import { createAlphaHangarAudio, JET_CLOTH_URLS } from './alphaHangarAudio';
import wireAlphaHangarAudio from './alphaHangarAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const param = () => ({
	value: 0,
	setValueAtTime: vi.fn(),
	linearRampToValueAtTime: vi.fn(),
	exponentialRampToValueAtTime: vi.fn(),
	setTargetAtTime: vi.fn()
});
const node = () => ({ connect: (to: unknown) => to, disconnect: vi.fn() });
interface Voice {
	kind: 'noise' | 'tone' | 'cloth';
	from: number;
	ends: number | null;
}

/** A page's bus, and everything started on it. */
function bench() {
	const started: Voice[] = [];
	const gains: ReturnType<typeof param>[] = [];
	const pans: ReturnType<typeof param>[] = [];
	const voice = (tone: boolean) => {
		const v: Voice = { kind: 'tone', from: 0, ends: null };
		const made = {
			...node(),
			buffer: null as { url?: string } | null,
			frequency: param(),
			start(t: number) {
				v.from = t;
				if (!tone) v.kind = made.buffer?.url ? 'cloth' : 'noise';
				started.push(v);
			},
			stop: (t: number) => void (v.ends = t)
		};
		return made;
	};
	const kept = (all: ReturnType<typeof param>[]) => {
		const p = param();
		all.push(p);
		return p;
	};
	const ctx = {
		state: 'running',
		currentTime: 1,
		sampleRate: 100,
		createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
		decodeAudioData: (data: { url: string }) => Promise.resolve({ url: data.url }),
		createGain: () => ({ ...node(), gain: kept(gains) }),
		createBiquadFilter: () => ({ ...node(), frequency: param() }),
		createStereoPanner: () => ({ ...node(), pan: kept(pans) }),
		createBufferSource: () => voice(false),
		createOscillator: () => voice(true)
	};
	const engine = { bus: () => ({ ctx, out: node() }) } as unknown as SoundWireDeps['engine'];
	return { ctx, engine, started, gains, pans };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** ...with the cloth fetched. */
async function ready() {
	const b = bench();
	const audio = createAlphaHangarAudio(b.engine);
	audio.warm();
	await settle();
	return { ...b, audio };
}

const at = { x: 0, y: 1, z: 0 };
const ear: Ear = { eye: { x: 0, y: 1, z: 5 }, target: at, up: { x: 0, y: 1, z: 0 } };
let fetched: string[] = [];

beforeEach(() => {
	fetched = [];
	vi.stubGlobal(
		'Audio',
		class {
			canPlayType = () => 'probably';
		}
	);
	vi.stubGlobal('fetch', (url: string) => {
		fetched.push(url);
		const data = Object.assign(new ArrayBuffer(8), { url });
		return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(data) });
	});
});
afterEach(() => vi.unstubAllGlobals());

it('hears the cloth come off and the engines catch, and nothing of a stir or scrap going in', async () => {
	const heard = async (told: Partial<HangarTold>) => {
		const { audio, started } = await ready();
		audio.play({ at, ...told }, ear);
		return started;
	};
	expect((await heard({ uncovered: true })).map((v) => v.kind)).toEqual(['cloth']);
	expect(await heard({ stirred: true })).toEqual([]);
	// The scrap going in is a salvage's sound, not this.
	expect(await heard({ paid: 8, stage: 1 })).toEqual([]);
	const engines = await heard({ paid: 12, stage: 3 });
	expect(engines.map((v) => v.kind)).toEqual(['noise', 'tone', 'tone']);
	expect(engines.every((v) => v.ends !== null && v.ends > 1)).toBe(true);
});

it('is silent from across the town, and with nobody to hear it', async () => {
	const { audio, started } = await ready();
	audio.play({ at: { x: 0, y: 1, z: 900 }, uncovered: true }, ear);
	audio.play({ at, uncovered: true }, null);
	expect(started).toEqual([]);
});

it('fetches David’s file once, and levels it with its peak held down', async () => {
	const { audio } = await ready();
	audio.warm();
	expect(fetched).toEqual([JET_CLOTH_URLS.cloth_unfurl.ogg]);
	const db = 20 * Math.log10(jetClothGain());
	expect(JET_CLOTH_CLIP.lufs + db).toBeCloseTo(JET_CLOTH_LUFS, 6);
	expect(JET_CLOTH_CLIP.peakDb + db).toBeLessThan(-1.5);
});

it('comes from whichever jet it is told, and stays there as the camera turns', async () => {
	const { audio, pans } = await ready();
	// Looking down -z, +x is to the left.
	audio.cloth({ x: 8, y: 1, z: 0 }, ear);
	audio.cloth({ x: -8, y: 1, z: 0 }, ear);
	expect(pans[0]!.value).toBeLessThan(-0.1);
	expect(pans[1]!.value).toBeCloseTo(-pans[0]!.value, 6);
	audio.frame({ ...ear, target: { x: 0, y: 1, z: 10 } });
	expect(pans[0]!.setTargetAtTime.mock.lastCall![0]).toBeCloseTo(-pans[0]!.value, 6);
});

it('cuts a cloth still sounding when stopped', async () => {
	const { audio, started } = await ready();
	audio.cloth(at, ear);
	expect(started[0]!.ends).toBeNull();
	audio.stop();
	expect(started[0]!.ends).toBeLessThan(1.2);
});

/** The run from `from` by `plan` for `ms`, heard by somebody in the doorway through the page's wiring: when each cloth began (ms in), and the run it ends as. */
async function hearing(from: Run, ms: number, plan: Plan) {
	const b = bench();
	const wire = wireAlphaHangarAudio({ engine: b.engine } as SoundWireDeps);
	const h = rules.alphaHangar!.at;
	const spot = spotFrom(h, 0, ALPHA_HANGAR.deep / 2);
	const inDoorway: Ear = {
		eye: { x: spot.x, y: 2, z: spot.z },
		target: { x: h.x, y: 2, z: h.z },
		up: { x: 0, y: 1, z: 0 }
	};
	const frame = { run: from, rules, ended: null, ear: inDoorway } as unknown as SoundFrameCtx;
	wire.frame!(frame);
	await vi.waitFor(() => expect(fetched).toHaveLength(1));
	await settle();
	const steps = fly(from, rules, ms, plan);
	steps.forEach((step, k) => {
		b.ctx.currentTime = (k * STEP_MS) / 1000;
		wire.step!({ step, run: step.run, rules, ear: inDoorway } as unknown as SoundStepCtx);
		wire.frame!({ ...frame, run: step.run });
	});
	return {
		begun: b.started.filter((v) => v.kind === 'cloth').map((v) => v.from * 1000),
		told: steps.findIndex((s) => s.alphaHangar?.uncovered) * STEP_MS,
		run: end(from, steps),
		cut: () => (wire.reset!(), b.started.map((v) => v.ends))
	};
}
const rules = rulesOf(5);
const holdFor =
	(ms: number): Plan =>
	(_, t) => ({ exit: () => t === 0, exitHeld: () => t * STEP_MS < ms });

it('plays once in a run, as the cloth starts to move and not as the hold does', async () => {
	const out = await hearing(besideJet(rules, coveredHangar()), 6000, holdFor(6000));
	expect(out.run.alphaHangar!.uncoveredAt).toBeDefined();
	expect(out.begun).toHaveLength(1);
	expect(out.begun[0]).toBeCloseTo(out.told, 3);
	expect(out.begun[0]).toBeGreaterThan(HOLDS.uncover - HOLDS.press - 100);
	expect(out.cut()[0]).not.toBeNull();
});

it('is silent for a hold let go, and in a run whose cloth is off already', async () => {
	const half = await hearing(besideJet(rules, coveredHangar()), 4000, holdFor(HOLDS.uncover * 0.6));
	expect(half.run.alphaHangar!.uncoveredAt).toBeUndefined();
	expect(half.begun).toEqual([]);
	fetched = [];
	const bare = { ...coveredHangar(), uncoveredAt: -60_000 };
	expect((await hearing(besideJet(rules, bare), 3000, holdFor(3000))).begun).toEqual([]);
});

it('sounds the hangar raid klaxon and breach crash even from across town (#4369)', async () => {
	const { audio, started } = await ready();
	audio.play({ at: { x: 0, y: 1, z: 900 }, raidWarn: true }, ear);
	expect(started.filter((v) => v.kind === 'tone')).toHaveLength(3);
	const beforeCrash = started.length;
	audio.play({ at: { x: 0, y: 1, z: 900 }, breached: true }, ear);
	const crash = started.slice(beforeCrash);
	expect(crash.map((v) => v.kind)).toEqual(['noise', 'tone']);
	expect(crash.every((v) => v.ends !== null && v.ends > 1)).toBe(true);
});
