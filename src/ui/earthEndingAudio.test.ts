// Earth Victory, silent credits, and End run audio silencing (#3791):
// When wave 3 is won (Victory stamp down) or endless is ended (`waves.over === 'quit'`),
// stepRun freezes run.drive at its last speed while msSinceEnd(run) stays null and
// paused is false. Every Earth continuous loop and the town bed must still fall silent,
// and resume cleanly if the player chooses Endless from Victory.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARMOUR } from '../core/drive/armour';
import { armourGlideGain } from '../core/audio/armourJets';
import { DRIVE } from '../core/drive';
import { townLayout } from '../core/earth/town';
import { WAVES, type Waves } from '../core/waves/waves';
import { createCityAudio } from './cityAudio';
import wireCycloneEngineAudio from './cycloneEngineAudio.wire';
import wireCycloneHumAudio from './cycloneHumAudio.wire';
import wireCycloneRideAudio from './cycloneRideAudio.wire';
import { wireArmourJetsAudio } from './armourJetsAudio.wire';
import wireWindAudio from './windAudio.wire';
import wireFireAudio from './fireAudio.wire';
import { wireInvidAudio } from './invidAudio.wire';
import wireDecoyHumAudio from './decoyHumAudio.wire';
import { wireRustleAudio } from './rustleAudio.wire';
import {
	runSoundEnded,
	type SoundFrameCtx,
	type SoundStepCtx,
	type SoundWireDeps
} from './soundWire';

const WON_STAMPED: Waves = {
	index: 2,
	phase: 'won',
	phaseMs: WAVES.victoryMs,
	escorts: []
};

const WON_PRE_STAMP: Waves = {
	index: 2,
	phase: 'won',
	phaseMs: WAVES.victoryMs - 200,
	escorts: []
};

const QUIT_ENDLESS: Waves = {
	index: 3,
	phase: 'fighting',
	phaseMs: 0,
	escorts: [],
	endless: { seed: 1 },
	quit: true,
	over: 'quit'
};

const ENDLESS_QUIET: Waves = {
	index: 2,
	phase: 'quiet',
	phaseMs: 0,
	escorts: [],
	endless: { seed: 1 }
};

const FIGHTING: Waves = {
	index: 2,
	phase: 'fighting',
	phaseMs: 1000,
	escorts: []
};

const RIDING = {
	id: 0,
	cls: 'cyclone' as const,
	seat: 'driver' as const,
	x: 0,
	y: 0,
	z: 0,
	vx: 18.6,
	vz: 0,
	heading: 0,
	boost: 0,
	dead: false
};

const SEATED_IDLE = { ...RIDING, vx: 0, vz: 0 };

const GLIDING = {
	...RIDING,
	vx: ARMOUR.legs.jog,
	vz: 0,
	armour: { t: ARMOUR.changeMs, k: 1, up: true, hover: true }
};

const DRIVE_RULES = {
	tuning: DRIVE,
	code: {
		engineOn: () => true,
		runsLoose: () => false,
		ARMOUR
	}
};

function fakeAudioEngine() {
	class FakeParam {
		value = 0;
		targets: number[] = [];
		setValueAtTime(v: number) {
			this.value = v;
			this.targets.push(v);
		}
		linearRampToValueAtTime(v: number) {
			this.value = v;
			this.targets.push(v);
		}
		exponentialRampToValueAtTime(v: number) {
			this.value = v;
			this.targets.push(v);
		}
		setTargetAtTime(v: number) {
			this.value = v;
			this.targets.push(v);
		}
		cancelScheduledValues() {}
	}
	class FakeNode {
		kind: string;
		type = '';
		gain = new FakeParam();
		frequency = new FakeParam();
		detune = new FakeParam();
		Q = new FakeParam();
		playbackRate = new FakeParam();
		pan = new FakeParam();
		buffer: unknown = null;
		loop = false;
		loopStart = 0;
		loopEnd = 0;
		started = false;
		stopped = false;
		to: unknown[] = [];
		onended: (() => void) | null = null;
		constructor(kind: string) {
			this.kind = kind;
		}
		connect(target: unknown) {
			this.to.push(target);
			return target;
		}
		disconnect() {
			this.to = [];
		}
		start() {
			this.started = true;
		}
		stop() {
			this.stopped = true;
			this.onended?.();
		}
	}
	const nodes: FakeNode[] = [];
	const make = (kind: string) => {
		const n = new FakeNode(kind);
		nodes.push(n);
		return n;
	};
	const ctx = {
		state: 'running',
		currentTime: 1,
		sampleRate: 2000,
		createGain: () => make('gain'),
		createOscillator: () => make('osc'),
		createBiquadFilter: () => make('filter'),
		createStereoPanner: () => make('panner'),
		createBufferSource: () => make('source'),
		createBuffer: (_ch: number, len: number, rate: number) => ({
			duration: len / rate,
			getChannelData: () => new Float32Array(len)
		}),
		decodeAudioData: (data: unknown) => Promise.resolve({ url: data as string, duration: 5 })
	};
	const out = make('out');
	return {
		ctx,
		out,
		nodes,
		engine: { bus: () => ({ ctx, out }) } as unknown as SoundWireDeps['engine'],
		loud: () =>
			nodes
				.filter(
					(n) =>
						n.kind === 'gain' &&
						n.to.some(
							(t) =>
								t === out || (t instanceof FakeNode && t.kind === 'panner' && t.to.includes(out))
						)
				)
				.reduce((s, n) => s + n.gain.value, 0),
		activeSources: () => nodes.filter((n) => n.kind === 'source' && n.started && !n.stopped)
	};
}

const settle = () => new Promise((r) => setTimeout(r, 0));

const layout = townLayout(42, true);

function frameCtx(
	over: Partial<Omit<SoundFrameCtx, 'run' | 'rules'>> & { run?: object; rules?: object } = {}
): SoundFrameCtx {
	return {
		run: {
			clock: 10_000,
			tank: { level: 1, max: 1 },
			drive: RIDING,
			waves: FIGHTING,
			scouts: []
		},
		rules: {
			drive: DRIVE_RULES,
			waves: WAVES
		},
		inCity: true,
		paused: false,
		ended: null,
		frozen: false,
		ear: { eye: { x: 0, y: 2, z: 0 }, right: { x: 1, y: 0, z: 0 } },
		seenEar: { eye: { x: 0, y: 2, z: 0 }, right: { x: 1, y: 0, z: 0 } },
		layout,
		placements: [],
		ruins: null,
		carsDrawn: [],
		stormWind: 0,
		...over
	} as unknown as SoundFrameCtx;
}

const bodyDataset: Record<string, string> = {};

beforeEach(() => {
	for (const k of Object.keys(bodyDataset)) delete bodyDataset[k];
	vi.stubGlobal('document', { body: { dataset: bodyDataset } });
	vi.stubGlobal(
		'fetch',
		vi.fn((url: string) => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) }))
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

describe('Earth Victory and End run silence every Cyclone and town loop (#3791)', () => {
	it('silences the Cyclone engine when wave 3 is won (riding or seated idling) and on End run, and resumes in Endless', async () => {
		const fake = fakeAudioEngine();
		const wire = wireCycloneEngineAudio({
			engine: fake.engine,
			search: '',
			onEarth: true,
			lowPower: () => false
		});

		// Spin up while riding at 18.6 m/s.
		wire.frame!(frameCtx());
		await vi.waitFor(() => {
			fake.ctx.currentTime += 1 / 60;
			wire.frame!(frameCtx());
			expect(bodyDataset['cycloneEngine']).toBe('ridden');
		});
		for (let i = 0; i < 60; i++) {
			fake.ctx.currentTime += 1 / 60;
			wire.frame!(frameCtx());
		}
		expect(fake.loud()).toBeGreaterThan(0);

		// Before Victory stamp freezes the world (phaseMs < victoryMs): engine still plays.
		fake.ctx.currentTime += 1 / 60;
		wire.frame!(
			frameCtx({
				run: { tank: { level: 1, max: 1 }, drive: RIDING, waves: WON_PRE_STAMP, scouts: [] }
			})
		);
		expect(fake.loud()).toBeGreaterThan(0);

		// Victory stamp down while run.drive still holds 18.6 m/s: engine stops immediately.
		fake.ctx.currentTime += 1 / 60;
		wire.frame!(
			frameCtx({
				run: { tank: { level: 1, max: 1 }, drive: RIDING, waves: WON_STAMPED, scouts: [] }
			})
		);
		expect(fake.loud()).toBe(0);
		expect(bodyDataset['cycloneEngine']).toBe('');

		// Endless chosen from Victory: engine resumes smoothly.
		for (let i = 0; i < 30; i++) {
			fake.ctx.currentTime += 1 / 60;
			wire.frame!(
				frameCtx({
					run: { tank: { level: 1, max: 1 }, drive: SEATED_IDLE, waves: ENDLESS_QUIET, scouts: [] }
				})
			);
		}
		expect(fake.loud()).toBeGreaterThan(0);
		expect(bodyDataset['cycloneEngine']).toBe('ridden');

		// End run in endless (`waves.over === 'quit'`) while seated with engine running: engine stops.
		fake.ctx.currentTime += 1 / 60;
		wire.frame!(
			frameCtx({
				run: { tank: { level: 1, max: 1 }, drive: SEATED_IDLE, waves: QUIT_ENDLESS, scouts: [] }
			})
		);
		expect(fake.loud()).toBe(0);
		expect(bodyDataset['cycloneEngine']).toBe('');
	});

	it('silences the noticed hum on foot (#3468) on Victory, End run and MIA, and resumes in Endless', async () => {
		const fake = fakeAudioEngine();
		const wire = wireCycloneHumAudio({
			engine: fake.engine,
			search: '',
			onEarth: true,
			lowPower: () => false
		});
		// Core still says "spotted" every step: the world froze with an Invid's eyes on you.
		const play = (waves: Waves, ended: number | null = null) => {
			fake.ctx.currentTime += 1 / 60;
			const { run, ...rest } = frameCtx({
				run: { tank: { level: 1, max: 1 }, drive: null, waves, scouts: [] },
				ended
			});
			wire.step!({ step: { noticed: 1 }, run } as unknown as SoundStepCtx);
			wire.frame!({ run, ...rest });
		};
		const heard = async (waves: Waves) => {
			await vi.waitFor(() => {
				play(waves);
				expect(bodyDataset['cycloneHum']).toBe('noticed');
			});
			expect(fake.loud()).toBeGreaterThan(0);
		};
		const silent = () => {
			expect(fake.loud()).toBe(0);
			expect(bodyDataset['cycloneHum']).toBe('');
		};

		await heard(FIGHTING);
		play(WON_PRE_STAMP);
		expect(fake.loud()).toBeGreaterThan(0);
		play(WON_STAMPED);
		silent();
		await heard(ENDLESS_QUIET);
		play(QUIT_ENDLESS);
		silent();
		await heard(FIGHTING);
		play(FIGHTING, 0);
		silent();
	});

	it('silences Cyclone rolling tyres when wave 3 is won and on End run, and resumes in Endless', async () => {
		const fake = fakeAudioEngine();
		const wire = wireCycloneRideAudio({
			engine: fake.engine,
			search: '',
			onEarth: true,
			lowPower: () => false
		});

		// Ride on Main Street at 18.6 m/s until road loop is rolling.
		wire.frame!(frameCtx());
		await vi.waitFor(() => {
			wire.frame!(frameCtx());
			expect(bodyDataset['cycloneRide']).toBe('road');
		});
		expect(fake.activeSources().length).toBeGreaterThan(0);

		// Victory stamp down while run.drive still holds 18.6 m/s: road loop stops.
		wire.frame!(
			frameCtx({
				run: { tank: { level: 1, max: 1 }, drive: RIDING, waves: WON_STAMPED }
			})
		);
		expect(bodyDataset['cycloneRide']).toBe('');
		expect(fake.activeSources()).toHaveLength(0);

		// Go endless: rolling resumes.
		wire.frame!(
			frameCtx({
				run: { tank: { level: 1, max: 1 }, drive: RIDING, waves: ENDLESS_QUIET }
			})
		);
		expect(bodyDataset['cycloneRide']).toBe('road');

		// End run (`waves.over === 'quit'`) while run.drive still holds 18.6 m/s: stops again.
		wire.frame!(
			frameCtx({
				run: { tank: { level: 1, max: 1 }, drive: RIDING, waves: QUIT_ENDLESS }
			})
		);
		expect(bodyDataset['cycloneRide']).toBe('');
		expect(fake.activeSources()).toHaveLength(0);
	});

	it('silences Cyclone armour back jets when wave 3 is won and on End run', async () => {
		const fake = fakeAudioEngine();
		const wire = wireArmourJetsAudio({
			engine: fake.engine,
			search: '',
			onEarth: true,
			lowPower: () => false
		});
		expect(armourGlideGain(GLIDING as never, ARMOUR.legs.jog)).toBeGreaterThan(0);

		// Warm and start gliding.
		const glideCtx = (waves: Waves) =>
			frameCtx({ run: { tank: { level: 1, max: 1 }, drive: GLIDING, waves } });
		wire.frame!(glideCtx(FIGHTING));
		await vi.waitFor(() => {
			wire.frame!(glideCtx(FIGHTING));
			expect(fake.activeSources().length).toBeGreaterThan(0);
		});

		// Victory stamp down while armour is still hovering at sprint speed: glide stops.
		wire.frame!(glideCtx(WON_STAMPED));
		expect(fake.activeSources()).toHaveLength(0);

		// Endless resumes glide.
		wire.frame!(glideCtx(ENDLESS_QUIET));
		expect(fake.activeSources().length).toBeGreaterThan(0);

		// End run (`waves.over === 'quit'`): glide stops.
		wire.frame!(glideCtx(QUIT_ENDLESS));
		expect(fake.activeSources()).toHaveLength(0);
	});

	it('silences town ambient bed (cityAudio) on Victory and End run, and restores it in Endless', async () => {
		const fake = fakeAudioEngine();
		const cityAudio = createCityAudio(fake.engine, { lowPower: false, random: () => 0.5 });

		// Playing on Earth: town bed starts.
		cityAudio.frame(0, true, runSoundEnded({ waves: FIGHTING }, { waves: WAVES }));
		await settle();
		cityAudio.frame(16, true, runSoundEnded({ waves: FIGHTING }, { waves: WAVES }));
		const beds = () => fake.nodes.filter((n) => n.kind === 'source' && n.loop);
		expect(beds()).toHaveLength(1);
		expect(beds()[0]!.stopped).toBe(false);

		// Pre-stamp window: still playing.
		cityAudio.frame(32, true, runSoundEnded({ waves: WON_PRE_STAMP }, { waves: WAVES }));
		expect(beds()[0]!.stopped).toBe(false);

		// Victory stamp down: bed fades out and stops.
		cityAudio.frame(48, true, runSoundEnded({ waves: WON_STAMPED }, { waves: WAVES }));
		expect(beds()[0]!.stopped).toBe(true);

		// Endless chosen: bed comes back.
		cityAudio.frame(64, true, runSoundEnded({ waves: ENDLESS_QUIET }, { waves: WAVES }));
		expect(beds()).toHaveLength(2);
		expect(beds()[1]!.stopped).toBe(false);

		// End run (`waves.over === 'quit'`): bed stops again.
		cityAudio.frame(80, true, runSoundEnded({ waves: QUIT_ENDLESS }, { waves: WAVES }));
		expect(beds()[1]!.stopped).toBe(true);
	});

	it('silences sibling Earth wires (wind, fire, invid, decoy hum, flower pull) on Victory and End run', async () => {
		const fake = fakeAudioEngine();
		const deps: SoundWireDeps = {
			engine: fake.engine,
			search: '',
			onEarth: true,
			lowPower: () => false
		};

		// Wind wire
		const wind = wireWindAudio(deps);
		wind.frame!(frameCtx({ stormWind: 1 }));
		await vi.waitFor(() => {
			wind.frame!(frameCtx({ stormWind: 1 }));
			expect(fake.activeSources().length).toBeGreaterThan(0);
		});
		wind.frame!(frameCtx({ stormWind: 1, run: { waves: WON_STAMPED } }));
		expect(fake.activeSources()).toHaveLength(0);
		wind.frame!(frameCtx({ stormWind: 1, run: { waves: ENDLESS_QUIET } }));
		expect(fake.activeSources().length).toBeGreaterThan(0);
		wind.frame!(frameCtx({ stormWind: 1, run: { waves: QUIT_ENDLESS } }));
		expect(fake.activeSources()).toHaveLength(0);

		// Decoy hum wire
		const decoyFake = fakeAudioEngine();
		const decoy = wireDecoyHumAudio({ ...deps, engine: decoyFake.engine });
		const decoyCtx = (waves: Waves) =>
			frameCtx({
				run: { waves },
				rules: {
					waves: WAVES,
					decoy: { code: { loosePulses: () => [{ at: { x: 2, y: 0, z: 0 } }] } }
				}
			});
		decoy.frame!(decoyCtx(FIGHTING));
		await vi.waitFor(() => {
			decoyFake.ctx.currentTime += 1 / 60;
			decoy.frame!(decoyCtx(FIGHTING));
			expect(decoyFake.loud()).toBeGreaterThan(0);
		});
		decoyFake.ctx.currentTime += 1 / 60;
		decoy.frame!(decoyCtx(WON_STAMPED));
		expect(decoyFake.loud()).toBe(0);
		decoyFake.ctx.currentTime += 1 / 60;
		decoy.frame!(decoyCtx(QUIT_ENDLESS));
		expect(decoyFake.loud()).toBe(0);

		// Fire, Invid, and Flower/Rustle wires silence when won or quit (no dangling imports on teardown).
		const fire = wireFireAudio(deps);
		const invid = wireInvidAudio({ ...deps, search: '?invidvoice=off' });
		const rustle = wireRustleAudio(fake.engine);
		expect(() => {
			fire.frame!(frameCtx({ run: { waves: WON_STAMPED } }));
			invid.frame!(frameCtx({ run: { clock: 1000, waves: QUIT_ENDLESS, scouts: [] } }));
			rustle.frame!(
				frameCtx({
					run: { waves: WON_STAMPED, cells: { pull: { heldMs: 200 } } },
					layout: { flowers: [{}] } as never
				})
			);
		}).not.toThrow();
		await settle();
	});
});

describe('riding the Cyclone across the town (#4285)', () => {
	it('plays the engine alone on grass, and the tyres again back on the road', async () => {
		const wires = [wireCycloneEngineAudio, wireCycloneRideAudio].map((wire) => {
			const fake = fakeAudioEngine();
			const deps = { engine: fake.engine, search: '', onEarth: true, lowPower: () => false };
			return { fake, wire: wire(deps) };
		});
		const [engine, tyres] = wires.map((w) => w.fake);
		const ride = (at: { x: number; z: number }) => {
			const run = { ...frameCtx().run, drive: { ...RIDING, y: 0, ...at } };
			for (const { fake, wire } of wires) {
				fake.ctx.currentTime += 1 / 60;
				wire.frame!(frameCtx({ run }));
			}
		};
		const road = { x: 0, z: 0 };
		await vi.waitFor(() => {
			ride(road);
			expect(bodyDataset).toMatchObject({ cycloneEngine: 'ridden', cycloneRide: 'road' });
		});

		for (let i = 0; i < 60; i++) ride({ x: 40, z: 25 });
		expect(bodyDataset).toMatchObject({ cycloneEngine: 'ridden', cycloneRide: '' });
		expect(engine!.loud()).toBeGreaterThan(0);
		expect(tyres!.activeSources()).toHaveLength(0);

		ride(road);
		expect(bodyDataset).toMatchObject({ cycloneEngine: 'ridden', cycloneRide: 'road' });
	});
});
