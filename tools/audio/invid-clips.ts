// Renders the Invid's three voices (#3433) to files with the game's own sounds
// and the game's own hearing (core/audio/invidVoices, core/audio/invid), and
// measures them: the clips on David's card.
//
//   npx tsx tools/audio/invid-clips.ts <folder>
//
// The clip: one Scout walks past, notices you, runs at you, strikes, is hit and
// goes down; then sixteen come; then an Enforcer from far off, its three lights
// and its beam. The Enforcer's sounds are only here, to hear whether a voice
// suits something ten metres tall: in the game it keeps its stand-ins.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { INVID_UNHEARD, hearInvid } from '../../src/core/audio/invid.ts';
import { INVID_VOICE_NAMES, type InvidVoice } from '../../src/core/audio/invidPick.ts';
import {
	SYNTH_RATE as RATE,
	dies,
	glide,
	levelled,
	loudness,
	swell,
	synth,
	type Synth
} from '../../src/core/audio/invidSynth.ts';
import {
	AH,
	AIR,
	EE,
	OH,
	PAD,
	PLATE,
	SHELL,
	voiceParts
} from '../../src/core/audio/invidVoices.ts';
import { seeded } from '../../src/core/breach/random.ts';
import { createHealth } from '../../src/core/combat/damage.ts';
import { invidActs } from '../../src/core/earth/invidActs.ts';
import { SCOUT, type Scout } from '../../src/core/earth/scout.ts';

const FPS = 60;
/** When the crowd comes, when the Enforcer does, and the end (s). */
const CROWD = 14.5;
const GIANT = 25;
const END = 36;
const EAR = {
	eye: { x: 0, y: 1.7, z: 0 },
	target: { x: 0, y: 1.7, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

type Spot = readonly [t: number, x: number, z: number];
/** Along `path` at `t`. */
function along(path: readonly Spot[], t: number) {
	const k = path.findIndex((p) => p[0] > t);
	if (k <= 0) return k ? path.at(-1)! : path[0]!;
	const [a, b] = [path[k - 1]!, path[k]!];
	const u = (t - a[0]) / (b[0] - a[0]);
	return [t, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u] as const;
}

/** What one does in the clip: its way, and when (s) it does the rest. */
interface Part {
	readonly id: number;
	readonly path: readonly Spot[];
	readonly from: number;
	readonly to: number;
	readonly notices?: number;
	readonly strikes?: readonly number[];
	readonly hurt?: number;
	readonly down?: number;
	readonly flies?: readonly [number, number];
}
const rnd = seeded(3433);
const CAST: readonly Part[] = [
	{
		id: 1,
		path: [
			[0, -34, 9],
			[8, 10, 7],
			[9.6, 10, 7],
			[10.6, 2.6, 1.6],
			[END, 2.6, 1.6]
		],
		from: 0,
		to: CROWD,
		notices: 8.3,
		strikes: [10.8],
		hurt: 12.3,
		down: 13
	},
	...Array.from({ length: 16 }, (_, k): Part => {
		const side = (rnd() - 0.5) * 60;
		const late = CROWD + (k / 16) * 2;
		const flies = k % 6 === 4;
		return {
			id: k + 2,
			path: [
				[late, side, 72 + rnd() * 14],
				[late + 8 + rnd(), side * 0.15 + (rnd() - 0.5) * 7, 3 + rnd() * 5],
				[END, 0, 4]
			],
			from: CROWD,
			to: GIANT - 0.6,
			notices: late + 1.5 + rnd() * 3,
			...(k < 2 ? { strikes: [23.2 + k * 0.7] } : {}),
			...(flies ? { flies: [late + 2, late + 6.5] as const } : {})
		};
	})
];

function scoutAt(p: Part, t: number, was: Scout | undefined): Scout {
	const [, x, z] = along(p.path, t);
	const up = p.flies && t >= p.flies[0] && t < p.flies[1];
	const swells = p.flies && !up && t >= p.flies[0] - 0.7 && t < p.flies[0];
	const gone = was ? Math.hypot(x - was.position.x, z - was.position.z) : 0;
	const strike = p.strikes?.find((s) => t >= s && t < s + 1.06);
	const into = strike === undefined ? 0 : (t - strike) * 1000;
	const { raiseMs, swipeMs } = SCOUT.claw;
	const phase = into < raiseMs ? 'raise' : into < raiseMs + swipeMs ? 'swipe' : 'rest';
	const dead = p.down !== undefined && t >= p.down;
	const health = createHealth('grunt');
	return {
		id: p.id,
		position: { x, y: up ? 6 : 0, z },
		walked: (was?.walked ?? 0) + (up ? 0 : gone),
		speed: gone * FPS,
		health: { ...health, left: dead ? 0 : p.hurt !== undefined && t >= p.hurt ? 1 : 2 },
		alert: { state: p.notices !== undefined && t >= p.notices ? 'spotted' : 'unaware' },
		claw: strike === undefined ? null : { phase, ms: into },
		...(up || swells ? { flight: { phase: up ? 'air' : 'swell' } } : {}),
		...(dead ? { fell: true } : {})
	} as unknown as Scout;
}

/** What an Enforcer would have in each voice. */
const GIANTS: Readonly<
	Record<
		InvidVoice,
		{ step(s: Synth): void; note(s: Synth, k: number): void; beam(s: Synth): void }
	>
> = {
	crab: {
		step(s) {
			s.ring(0.01, [[52, 0.16, 1] as const, [118, 0.08, 0.7] as const], 1.6, 1.5, 0.02);
			s.ring(
				0.012,
				SHELL.map(([hz, d, a]) => [hz * 0.36, d * 3, a] as const),
				0.9,
				1,
				0.01
			);
			s.noise(0.01, 0.6, [[glide(900, 250), 0.8, 0.8]], dies(5));
			s.rattle(0.35, 0.6, glide(34, 18), SHELL, swell(0.3, 0.5), 0.5);
		},
		note(s, k) {
			const hz = [110, 147, 220][k]!;
			s.rattle(0, 0.62, hz, SHELL, swell(0.15, 0.25), 0.8 + k * 0.35);
			s.noise(0, 0.62, [[hz * 9, 12, 0.8]], swell(0.2, 0.25));
		},
		beam(s) {
			s.noise(0, 2.2, [[260, 0.8, 1.6] as const, [1400, 1, 1] as const], swell(0.03, 0.12));
			s.rattle(0, 2.2, 150, SHELL, swell(0.03, 0.12), 0.7);
		}
	},
	walker: {
		step(s) {
			s.ring(0.01, [[48, 0.18, 1] as const, [104, 0.09, 0.7] as const], 1.6, 1.5, 0.02);
			s.ring(
				0.012,
				PLATE.map(([hz, d, a]) => [hz * 0.34, d * 4, a] as const),
				0.8,
				1,
				0.01
			);
			s.noise(0.02, 0.5, [[glide(1100, 250), 0.8, 0.7]], dies(5));
			s.tone(0.3, 0.6, glide(210, 120), (u) => 0.2 * swell(0.2, 0.4)(u), 1);
			s.noise(0.45, 0.6, AIR, (u) => 0.4 * dies(3)(u));
		},
		note(s, k) {
			const hz = [262, 349, 523][k]!;
			s.tone(0, 0.62, hz, swell(0.12, 0.25), 1);
			s.tone(0, 0.62, hz * 1.008, swell(0.12, 0.25), 1);
			s.ring(0.002, PLATE, 0.8);
		},
		beam(s) {
			s.noise(0, 2.2, [[300, 0.8, 1.8] as const, [2100, 1, 0.9] as const], swell(0.03, 0.12));
			s.tone(0, 2.2, 131, (u) => 0.5 * swell(0.03, 0.12)(u), 1);
			s.tone(0, 2.2, 197, (u) => 0.4 * swell(0.03, 0.12)(u), 1);
		}
	},
	hive: {
		step(s) {
			s.ring(0.01, [[46, 0.2, 1] as const, [96, 0.1, 0.8] as const], 1.8, 0.8, 0.02);
			s.ring(
				0.012,
				PAD.map(([hz, d, a]) => [hz * 0.7, d * 3, a] as const),
				0.9,
				0.3,
				0.01
			);
			s.noise(0.01, 0.6, [[glide(700, 200), 0.8, 1]], dies(5));
			s.throat(0.25, 0.8, glide(66, 52), OH, (u) => 0.8 * swell(0.3, 0.5)(u), {
				rough: 0.8,
				breath: 0.5
			});
		},
		note(s, k) {
			const hz = [131, 175, 262][k]!;
			const choir = { rough: 0.3, breath: 0.3 };
			for (const by of [1, 1.012, 0.5]) s.throat(0, 0.66, hz * by, AH, swell(0.2, 0.25), choir);
		},
		beam(s) {
			const roar = { rough: 1, breath: 1 };
			s.throat(0, 2.2, (u) => 98 + 6 * Math.sin(u * 60), AH, swell(0.03, 0.12), roar);
			s.throat(0, 2.2, 196, EE, (u) => 0.7 * swell(0.03, 0.12)(u), roar);
			s.noise(0, 2.2, [[280, 0.8, 1.6]], swell(0.03, 0.12));
		}
	}
};

/** `pcm` into the two sides, from `at` s. */
function mix(
	sides: readonly [Float32Array, Float32Array],
	pcm: Float32Array,
	at: number,
	{ gain, pan, rate }: { gain: number; pan: number; rate: number }
) {
	const from = Math.round(at * RATE);
	const angle = ((pan + 1) * Math.PI) / 4;
	const by = [Math.cos(angle) * gain, Math.sin(angle) * gain];
	for (let i = 0; ; i++) {
		const p = i * rate;
		const k = Math.floor(p);
		if (k + 1 >= pcm.length || from + i >= sides[0].length) return;
		const y = pcm[k]! + (pcm[k + 1]! - pcm[k]!) * (p - k);
		sides[0][from + i]! += y * by[0]!;
		sides[1][from + i]! += y * by[1]!;
	}
}

function render(voice: InvidVoice, file: string) {
	const pcm = new Map(voiceParts(voice).map((m) => [`${m.name}:${m.take}`, m.pcm()]));
	const sides = [new Float32Array(END * RATE), new Float32Array(END * RATE)] as const;
	const draw = seeded(7);
	let state = INVID_UNHEARD;
	let scouts: Scout[] = [];
	interface Going {
		gain: number;
		pan: number;
		rate: number;
		at: number;
	}
	const going = new Map<string, Going>();
	const each = RATE / FPS;
	for (let f = 0; f < END * FPS; f++) {
		const t = f / FPS;
		const now = CAST.filter((p) => t >= p.from && t < p.to).map((p) =>
			scoutAt(
				p,
				t,
				scouts.find((s) => s.id === p.id)
			)
		);
		const heard = hearInvid(state, t * 1000, invidActs(scouts, now), now, EAR, {
			voice,
			random: draw
		});
		scouts = now;
		state = heard.state;
		for (const p of heard.plays) mix(sides, pcm.get(`${p.sound}:${p.take}`)!, t, p);
		for (const l of heard.loops)
			if (!going.has(l.key)) going.set(l.key, { gain: 0, pan: l.pan, rate: l.rate, at: draw() });
		for (const [key, g] of going) {
			const l = heard.loops.find((o) => o.key === key);
			const loop = pcm.get(`${key.split(':')[0]}:0`)!;
			const to = l?.gain ?? 0;
			for (let i = 0; i < each; i++) {
				g.gain += (to - g.gain) / (0.06 * RATE);
				if (l) {
					g.pan += (l.pan - g.pan) / (0.06 * RATE);
					g.rate += (l.rate - g.rate) / (0.25 * RATE);
				}
				g.at = (g.at + g.rate) % loop.length;
				const y = loop[Math.floor(g.at)]! * g.gain;
				const angle = ((g.pan + 1) * Math.PI) / 4;
				sides[0][f * each + i]! += y * Math.cos(angle);
				sides[1][f * each + i]! += y * Math.sin(angle);
			}
		}
	}
	const giant = GIANTS[voice];
	const one = (seconds: number, db: number, make: (s: Synth) => void) => {
		const s = synth(seconds, 3426);
		make(s);
		return levelled(s.pcm, db);
	};
	const step = one(1.2, -13, (s) => giant.step(s));
	// A foot each three quarters of a second, coming on.
	for (let k = 0; k < 8; k++)
		mix(sides, step, GIANT + k * 0.75, {
			gain: 0.16 + 0.1 * k,
			pan: 0.5 - k * 0.06,
			rate: 1 + (k % 2) * 0.05
		});
	const beamAt = GIANT + 6.2;
	for (let k = 0; k < 3; k++)
		mix(
			sides,
			one(0.7, -14, (s) => giant.note(s, k)),
			beamAt + k * 0.7,
			{ gain: 1, pan: 0, rate: 1 }
		);
	mix(
		sides,
		one(2.25, -11, (s) => giant.beam(s)),
		beamAt + 2.1,
		{ gain: 1, pan: 0, rate: 1 }
	);
	const both = new Float32Array(sides[0].length * 2);
	for (let i = 0; i < sides[0].length; i++) {
		both[i * 2] = sides[0][i]!;
		both[i * 2 + 1] = sides[1][i]!;
	}
	let peak = 0;
	for (const y of both) peak = Math.max(peak, Math.abs(y));
	// Turned up alike in all three, for a phone; never past full scale.
	const up = 1.6;
	const ran = spawnSync(
		'ffmpeg',
		// prettier-ignore
		['-y', '-v', 'error', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', '-',
			'-af', `volume=${up},alimiter=limit=0.9:level=false`, '-ar', '48000', '-b:a', '160k', file],
		{ input: Buffer.from(both.buffer), maxBuffer: 1 << 28 }
	);
	if (ran.status !== 0) throw new Error(ran.stderr.toString());
	const part = (from: number, to: number) => {
		const mono = sides[0]
			.slice(from * RATE, to * RATE)
			.map((y, i) => y + sides[1][from * RATE + i]!);
		return `${loudness(mono).toFixed(1)} (phone ${loudness(mono, 500).toFixed(1)})`;
	};
	console.log(
		`${voice}: peak ${peak.toFixed(2)}; walks by ${part(4, 7)}, claw up ${part(10.8, 11.25)}, crowd ${part(20, 23)}, claw in the crowd ${part(23.2, 23.6)}, beam ${part(33.5, 35)} dB`
	);
}

const out = resolve(process.argv[2] ?? 'test-results/invid');
mkdirSync(out, { recursive: true });
for (const voice of INVID_VOICE_NAMES) render(voice, join(out, `invid-voice-${voice}.m4a`));
