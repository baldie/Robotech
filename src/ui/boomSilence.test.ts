// Silence before the boom (#2741), through the real engine, film and shield sounds.
import { describe, expect, it } from 'vitest';
import { BOOM_AFTER_S, BOOM_SILENCE } from '../core/audio/boomSilence';
import { createEngineAudio } from './engineAudio';
import { createShieldAudio } from './shieldAudio';

type Planned = { kind: 'set' | 'ramp'; value: number; at: number };

/** An AudioParam whose sets and ramps can be read back at any time. */
class Param {
	value = 0;
	target: number | null = null;
	plan: Planned[] = [];
	setValueAtTime(value: number, at: number) {
		this.plan.push({ kind: 'set', value, at });
	}
	linearRampToValueAtTime(value: number, at: number) {
		this.plan.push({ kind: 'ramp', value, at });
	}
	exponentialRampToValueAtTime() {}
	setTargetAtTime(target: number) {
		this.target = target;
	}
	cancelScheduledValues(from: number) {
		this.plan = this.plan.filter((p) => p.at < from);
	}
	at(t: number): number {
		let last = { value: this.value, at: 0 };
		for (const p of this.plan) {
			if (p.at > t) {
				if (p.kind === 'set') break;
				return last.value + ((p.value - last.value) * (t - last.at)) / (p.at - last.at);
			}
			last = p;
		}
		return last.value;
	}
}
class Node {
	to: Node[] = [];
	gain = new Param();
	pan = new Param();
	frequency = new Param();
	Q = new Param();
	delayTime = new Param();
	playbackRate = new Param();
	buffer: { url: string } | null = null;
	started: number | null = null;
	stopped: number | null = null;
	connect(to: Node) {
		this.to.push(to);
		return to;
	}
	disconnect() {}
	start(at = 0) {
		this.started = at;
	}
	stop(at = 0) {
		this.stopped = at;
	}
}
class Context {
	state = 'suspended';
	currentTime = 0;
	destination = new Node();
	sources: Node[] = [];
	createGain = () => new Node();
	createBiquadFilter = () => new Node();
	createStereoPanner = () => new Node();
	createDelay = () => new Node();
	createOscillator = () => new Node();
	createBufferSource = () => {
		const s = new Node();
		this.sources.push(s);
		return s;
	};
	decodeAudioData = (data: { url: string }) => Promise.resolve({ url: data.url, duration: 3 });
	resume() {
		this.state = 'running';
		return Promise.resolve();
	}
	suspend = () => Promise.resolve();
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function setup(search = '?boomsilence=on') {
	const made: Context[] = [];
	const deps = {
		createContext: () => {
			made.push(new Context());
			return made.at(-1) as unknown as AudioContext;
		},
		load: (url: string) => Promise.resolve(Object.assign(new ArrayBuffer(8), { url })),
		ogg: true,
		doc: Object.assign(new EventTarget(), { hidden: false })
	};
	const engine = createEngineAudio(search, deps);
	const shield = createShieldAudio(true, deps, { silence: search.includes('boomsilence=on') });
	engine.resume();
	shield.resume();
	for (let i = 0; i < 5; i++) await settle();
	const [ctx, shieldCtx] = made as [Context, Context];
	ctx.currentTime = shieldCtx.currentTime = 10;
	/** The explosions that sound: started, and not stopped before they start. */
	const booms = () =>
		ctx.sources.filter(
			(s) =>
				s.buffer?.url.match(/explosion/) &&
				s.to[0]!.to[0] === ownFader() &&
				(s.stopped === null || s.stopped > s.started!)
		);
	/** The last node before the speakers on the way from `from`. */
	const last = (c: Context, from: Node): Node =>
		from.to.includes(c.destination) ? from : last(c, from.to[0]!);
	const world = () => last(ctx, engine.bus()!.out as unknown as Node);
	let own: Node | null = null;
	/** Where a kill plays, found from one played before the test's own. */
	const ownFader = () => own;
	engine.film.kill();
	own = ctx.sources.at(-1)!.to[0]!.to[0]!;
	ctx.sources.length = 0;
	return { engine, shield, ctx, shieldCtx, booms, world, own: () => last(ctx, own!) };
}

describe('silence before the boom (#2741)', () => {
	it('takes the world to nothing, holds it, sounds one boom, and brings the world back under it', async () => {
		const { engine, ctx, booms, world, own } = await setup();
		expect(engine.silence()).toBe(true);
		const boom = 10 + BOOM_AFTER_S;
		for (const gate of [world(), own()]) {
			expect(gate.gain.at(10)).toBe(1);
			expect(gate.gain.at(10 + BOOM_SILENCE.fallS)).toBe(0);
			expect(gate.gain.at(boom - 0.03)).toBeCloseTo(0);
		}
		expect(booms().map((s) => s.started)).toEqual([boom]);
		// The boom at full level from its first sample; the world still coming back.
		expect(own().gain.at(boom)).toBeCloseTo(1);
		expect(world().gain.at(boom)).toBeCloseTo(0);
		expect(world().gain.at(boom + BOOM_SILENCE.returnS)).toBeCloseTo(1);
		// What the burst brings down in the silence adds no boom of its own...
		engine.film.kill();
		ctx.currentTime = boom - 0.05;
		engine.film.kill();
		expect(booms()).toHaveLength(1);
		// ...and after it, kills sound as ever.
		ctx.currentTime = boom + 0.01;
		engine.film.kill();
		expect(booms()).toHaveLength(2);
	});

	it('never stacks: none during a silence, nor on the heels of its boom', async () => {
		const { engine, ctx } = await setup();
		expect(engine.silence()).toBe(true);
		ctx.currentTime += 0.1;
		expect(engine.silence()).toBe(false);
		ctx.currentTime = 10 + BOOM_AFTER_S + 0.3;
		expect(engine.silence()).toBe(false);
		ctx.currentTime = 10 + BOOM_AFTER_S + BOOM_SILENCE.restS + 0.01;
		expect(engine.silence()).toBe(true);
	});

	it("cut short (MIA, the boss's lock), opens at once and sounds the boom now", async () => {
		const { engine, ctx, booms, world, own } = await setup();
		engine.silence();
		ctx.currentTime = 10.1;
		engine.endSilence();
		expect(booms().map((s) => s.started)).toEqual([10.1]);
		for (const gate of [world(), own()]) expect(gate.gain.at(10.13)).toBeCloseTo(1);
	});

	it('dying in a silence sounds one boom, at once, and brings the world back (#2774)', async () => {
		const { engine, ctx, booms, world, own } = await setup();
		engine.silence();
		ctx.currentTime = 10.1;
		engine.killingBlow();
		expect(booms().map((s) => s.started)).toEqual([10.1]);
		for (const gate of [world(), own()]) expect(gate.gain.at(10.13)).toBeCloseTo(1);
	});

	it.each(['', '?boomsilence=on'])(
		'dying with no silence on sounds its one boom: "%s"',
		async (search) => {
			const { engine, booms, world } = await setup(search);
			engine.killingBlow();
			expect(booms()).toHaveLength(1);
			expect(world().gain.plan).toEqual([]);
		}
	);

	it('restarted, drops the boom that waits', async () => {
		const { engine, ctx, booms, world } = await setup();
		engine.silence();
		ctx.currentTime = 10.1;
		engine.film.stop();
		engine.endSilence();
		expect(booms()).toHaveLength(0);
		expect(world().gain.at(10.13)).toBeCloseTo(1);
	});

	it('leaves the mute and the MIA hush alone', async () => {
		const { engine, world } = await setup();
		engine.silence();
		engine.setMuted(true);
		// The gate is not the master, so the world coming back cannot undo a mute.
		expect(world()).not.toBe(engine.bus()!.out);
		expect(world().gain.target).toBeNull();
	});

	it("dips the shield's own sounds the same", async () => {
		const { shield, shieldCtx } = await setup();
		shield.chime();
		shield.silence();
		// The gate is the one node on the speakers there.
		shield.suitButton();
		const gate = shieldCtx.sources.at(-1)!.to[0]!.to[0]!.to[0]!;
		expect(gate.to).toEqual([shieldCtx.destination]);
		expect(gate.gain.at(10.1)).toBe(0);
		expect(gate.gain.at(10 + BOOM_AFTER_S + BOOM_SILENCE.returnS)).toBeCloseTo(1);
		shieldCtx.currentTime = 10.1;
		shield.endSilence();
		expect(gate.gain.at(10.13)).toBeCloseTo(1);
	});

	it('does nothing with the toggle off, or with no boom to end it', async () => {
		const off = await setup('');
		expect(off.engine.silence()).toBe(false);
		expect(off.own().gain.plan).toEqual([]);
		const late = await setup();
		late.ctx.state = 'suspended';
		expect(late.engine.silence()).toBe(false);
		expect(late.world().gain.plan).toEqual([]);
	});
});
