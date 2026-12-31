/**
 * The curiosity scenes (./colony.curious) heard (#4064, ./colony.sounds.md): what the Invid
 * show, which of it sounds from where you listen, and which has no sound yet. The town is
 * played by the same steps with and without anybody listening. Tools only.
 *
 *   npx tsx tools/invid/swarm/colony.sounds.ts --scene repeat --voice crab --wav test-results/repeat.wav
 *   npx tsx tools/invid/swarm/colony.sounds.ts --scene repeat --voice off
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hearInvid, INVID_UNHEARD, type InvidPlay } from '../../../src/core/audio/invid';
import type { Ear } from '../../../src/core/audio/intruder';
import { hearReactions, missing, REACTIONS_UNHEARD } from '../../../src/core/audio/invidReactions';
import { INVID_VOICE_NAMES, type InvidVoice } from '../../../src/core/audio/invidPick';
import { SYNTH_RATE as RATE } from '../../../src/core/audio/invidSynth';
import { voiceParts } from '../../../src/core/audio/invidVoices';
import { expressionOf } from '../../../src/core/earth/colony/expression';
import type { InvidCue } from '../../../src/core/earth/colony/cues';
import { CURIOUS_REFERENCE } from '../../../src/core/earth/colony/curiosity';
import { STEP_MS } from '../../../src/core/loop';
import type { RunStep } from '../../../src/core/run';
import { wavFloat32 } from '../../audio/loops';
import { EAST, playScene, SCENES, smoke, STREET, type CuriousScene } from './colony.curious';
import { revision } from './runner';

export const HEARD_SCENES: Readonly<Record<string, CuriousScene>> = {
	...SCENES,
	crowd: {
		about: 'sixteen that see one flash together, and lose it together',
		scouts: Array.from({ length: 16 }, (_, k) => ({
			...{ d: -30 - 6 * (k >> 2), side: 5 * (k % 4) - 7.5, heading: EAST }
		})),
		script: [smoke(5, 0)],
		ticks: 300
	}
};

/** Somebody listening at `x`, `z`, looking down the street. */
export const earAt = (x: number, z: number): Ear => ({
	eye: { x, y: 1.7, z },
	target: { x: x + 10, y: 1.7, z },
	up: { x: 0, y: 1, z: 0 }
});
/** Across the street from the first Scout. */
export const LISTENS = { x: STREET.x - 30, z: 9 } as const;

export interface HeardStep {
	readonly tick: number;
	readonly plays: readonly InvidPlay[];
	/** Whose it was. */
	readonly from: number | null;
	readonly silent: readonly InvidCue[];
}

/** `steps` as the page hears them: reactions alone, with the voice's own hearing after. */
export function hear(steps: readonly RunStep[], ear: Ear | null, voice: InvidVoice | null) {
	let state = REACTIONS_UNHEARD;
	let voiced = INVID_UNHEARD;
	const out: HeardStep[] = [];
	steps.forEach(({ run, invidCues: cues, invidActs: acts, scouts, invidWeapons }, tick) => {
		const warned = !!(scouts?.spotted || invidWeapons);
		const heard = hearReactions(state, run.clock, { cues, acts, warned }, ear, voice);
		state = heard.state;
		let plays: readonly InvidPlay[] = [];
		if (voice && heard.play) {
			const by = hearInvid(voiced, run.clock, [heard.play], [], ear, { voice, random: () => 0.5 });
			({ state: voiced, plays } = by);
		}
		if (plays.length || heard.silent.length)
			out.push({ tick, plays, from: heard.play?.id ?? null, silent: heard.silent });
	});
	return out;
}

/** What was heard, `ticks` long, as a stereo WAV. */
export function wavOf(heard: readonly HeardStep[], ticks: number, voice: InvidVoice | null) {
	const long = Math.ceil(((ticks * STEP_MS) / 1000) * RATE);
	const sides = [new Float32Array(long), new Float32Array(long)] as const;
	const parts = voice ? voiceParts(voice) : [];
	for (const { tick, plays } of heard)
		for (const { sound, take, gain, pan, rate } of plays) {
			const pcm = parts.find((p) => p.name === sound && p.take === take)!.pcm();
			const from = Math.round(((tick * STEP_MS) / 1000) * RATE);
			const angle = ((pan + 1) * Math.PI) / 4;
			for (let i = 0; i * rate < pcm.length && from + i < long; i++) {
				const y = pcm[Math.floor(i * rate)]! * gain;
				sides[0][from + i]! += y * Math.cos(angle);
				sides[1][from + i]! += y * Math.sin(angle);
			}
		}
	return wavFloat32({ rate: RATE, channels: sides });
}

function main(args: readonly string[]) {
	const said = new Map<string, string>();
	for (let k = 0; k < args.length; k += 2) {
		const name = args[k]!.replace(/^--/, '');
		const value = args[k + 1];
		if (!['scene', 'town', 'voice', 'at', 'wav'].includes(name) || value === undefined)
			throw new Error(`What is ${args[k]}?`);
		said.set(name, value);
	}
	const name = said.get('scene') ?? 'repeat';
	const scene = HEARD_SCENES[name];
	if (!scene) throw new Error(`Scenes: ${Object.keys(HEARD_SCENES).join(', ')}`);
	const word = said.get('voice') ?? 'off';
	const voice = INVID_VOICE_NAMES.find((v) => v === word) ?? null;
	if (!voice && word !== 'off') throw new Error(`Voices: off, ${INVID_VOICE_NAMES.join(', ')}`);
	const [x = LISTENS.x, z = LISTENS.z] = said.get('at')?.split(',').map(Number) ?? [];
	if (!Number.isFinite(x) || !Number.isFinite(z)) throw new Error('--at is x,z in metres');
	const steps = playScene(scene, {
		town: Number(said.get('town') ?? 5),
		table: CURIOUS_REFERENCE
	});
	const heard = hear(steps, earAt(x, z), voice);
	const file = said.get('wav');
	if (file) {
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, wavOf(heard, steps.length, voice));
	}
	const wants: Record<string, number> = {};
	for (const { silent } of heard)
		for (const c of silent) wants[missing(c)] = (wants[missing(c)] ?? 0) + 1;
	console.log(
		JSON.stringify(
			{
				...revision(),
				command: `npx tsx tools/invid/swarm/colony.sounds.ts ${args.join(' ')}`,
				...{ scene: name, about: scene.about, voice: word, listens: { x, z } },
				// What the body shows by itself, sound or none.
				shows: steps.flatMap(({ run, invidCues = [] }, tick) =>
					invidCues.map((c) => {
						const s = run.scouts!.find((o) => o.id === c.id)!;
						const mood = expressionOf(s, run.colony!.tick - 1)?.mood;
						return `${tick} ${c.kind} ${c.id}: ${c.what} (${mood}), new ${c.novel.toFixed(2)}`;
					})
				),
				heard: heard.flatMap(({ tick, plays, from }) =>
					plays.map((p) => `${tick} ${from}: ${p.sound} ${p.take} at ${p.gain.toFixed(2)}`)
				),
				silent: wants,
				digest: createHash('sha256')
					.update(JSON.stringify(steps.at(-1)!.run))
					.digest('hex')
			},
			null,
			'\t'
		)
	);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	main(process.argv.slice(2));
