// Deep sand audio at the edge of the Earth map (#3463): wheels bogging down and
// boots sinking and dragging out, tested for acoustic invariants (loudness,
// phone-speaker presence, seamless loop join, distinct non-repeating takes) and
// end-to-end through `stepRun` riding from firm sand into deep sand.
import { describe, expect, it } from 'vitest';
import { createArmour } from '../drive/armour';
import { bogAt, SOFT } from '../earth/softSand';
import { STORM, stormOut } from '../earth/storm';
import { riding, stick, stormRules, whereabouts } from '../earth/storm.checks';
import { stepRun } from '../run';
import {
	DEEP_SAND,
	DEEP_SAND_STEP_IDLE,
	DEEP_SAND_STEP_TAKES,
	deepSandStepAt,
	deepSandStepPlay,
	deepSandStepTakes,
	deepSandWheelsLoop,
	deepSandWheelsVoice,
	SYNTH_RATE
} from './deepSand';
import { loudness } from './invidSynth';

const fixed = (v: number) => () => v;

function rms(pcm: Float32Array, from = 0, to = pcm.length): number {
	let sum = 0;
	const n = Math.max(1, to - from);
	for (let i = from; i < to; i++) sum += pcm[i]! * pcm[i]!;
	return Math.sqrt(sum / n);
}

describe('deep sand wheels loop (#3463)', () => {
	const loop = deepSandWheelsLoop();

	it('is a deterministic 5 s loop with no clipping, calibrated for desktop and phone speakers', () => {
		expect(loop.length).toBe(DEEP_SAND.wheels.loopS * SYNTH_RATE);
		// Deterministic across calls (direct element check avoids slow deep-diff on 160k samples).
		const again = deepSandWheelsLoop();
		expect(again.length).toBe(loop.length);
		expect(again.every((v, i) => v === loop[i])).toBe(true);
		let peak = 0;
		for (let i = 0; i < loop.length; i++) {
			const v = Math.abs(loop[i]!);
			expect(Number.isFinite(v)).toBe(true);
			if (v > peak) peak = v;
		}
		expect(peak).toBeGreaterThan(0.05);
		expect(peak).toBeLessThanOrEqual(0.9);
		const fullDb = loudness(loop);
		const phoneDb = loudness(loop, 300);
		expect(fullDb).toBeGreaterThan(DEEP_SAND.wheels.lufs - 1.5);
		expect(fullDb).toBeLessThan(DEEP_SAND.wheels.lufs + 1.5);
		// Most energy lives above 300 Hz so a phone speaker hears the sand churn clearly.
		expect(fullDb - phoneDb).toBeLessThan(3);
	});

	it('wraps seamlessly with no audible join and has heavy churning modulation', () => {
		// Adjacent sample step across the wrap is comparable to ordinary adjacent steps.
		let diffSq = 0;
		for (let i = 1; i < 4000; i++) {
			const d = loop[i]! - loop[i - 1]!;
			diffSq += d * d;
		}
		const typicalStep = Math.sqrt(diffSq / 3999);
		const seamStep = Math.abs(loop[0]! - loop[loop.length - 1]!);
		expect(seamStep).toBeLessThan(typicalStep * 5);
		// Energy across the join is even (no dip or surge at the wrap).
		const win = Math.round(0.05 * SYNTH_RATE);
		const startRms = rms(loop, 0, win);
		const endRms = rms(loop, loop.length - win, loop.length);
		expect(Math.max(startRms, endRms) / Math.min(startRms, endRms)).toBeLessThan(1.6);
		// Heavy churning modulation across the 5 s loop (not flat steady hiss, never silent).
		const slices: number[] = [];
		for (let i = 0; i + win <= loop.length; i += win) slices.push(rms(loop, i, i + win));
		const low = Math.min(...slices);
		const high = Math.max(...slices);
		expect(low).toBeGreaterThan(0.01);
		expect(high / low).toBeGreaterThan(1.4);
	});
});

describe('deepSandWheelsVoice (#3463)', () => {
	const rolling = (speed: number, boost = 0) => ({
		vx: speed,
		vz: 0,
		boost
	});

	it('is silent on firm sand, while stopped, in the air, or standing in armour', () => {
		expect(deepSandWheelsVoice(null, 1, 34)).toBeNull();
		expect(deepSandWheelsVoice(rolling(30), 0, 34)).toBeNull();
		expect(deepSandWheelsVoice(rolling(0), 1, 34)).toBeNull();
		expect(deepSandWheelsVoice(rolling(0.2), 1, 34)).toBeNull();
		expect(deepSandWheelsVoice({ ...rolling(20), air: true }, 1, 34)).toBeNull();
		expect(
			deepSandWheelsVoice({ ...rolling(8), armour: { ...createArmour(), up: true, k: 1 } }, 1, 34)
		).toBeNull();
	});

	it('catches early and grows stronger and grittier the deeper the sand gets', () => {
		const shallow = deepSandWheelsVoice(rolling(30), 0.1, 34)!;
		const mid = deepSandWheelsVoice(rolling(18), 0.5, 34)!;
		const deep = deepSandWheelsVoice(rolling(6), 1.0, 34)!;
		// Heard right away on entry before you feel slowed down.
		expect(shallow.gain).toBeGreaterThan(0.25);
		expect(mid.gain).toBeGreaterThan(shallow.gain);
		expect(deep.gain).toBeGreaterThan(mid.gain);
		expect(deep.cutoffHz).toBeGreaterThan(mid.cutoffHz);
		expect(mid.cutoffHz).toBeGreaterThan(shallow.cutoffHz);
		// Heavier/lower churn rate as the bike bogs down.
		expect(deep.rate).toBeLessThan(shallow.rate);
		// Flooring boost digs harder into the sand.
		const floored = deepSandWheelsVoice(rolling(6, 1), 1.0, 34)!;
		expect(floored.gain).toBeGreaterThan(deep.gain);
		expect(floored.rate).toBeGreaterThan(deep.rate);
	});

	it('catches before the Cyclone has lost its speed when ridden into deep sand through stepRun', () => {
		const rules = stormRules();
		const a = 0.7;
		const k = (SOFT.from - 5) / stormOut(Math.sin(a), Math.cos(a));
		let run = riding(rules, Math.sin(a) * k, Math.cos(a) * k, a);
		const entrySpeed = Math.hypot(run.drive!.vx, run.drive!.vz);
		const top = rules.drive!.tuning.classes.cyclone.top;
		// Still silent on firm sand.
		expect(deepSandWheelsVoice(run.drive, bogAt(run.drive!.x, run.drive!.z), top)).toBeNull();

		let firstAudibleSpeed = 0;
		let deepestGain = 0;
		const gas = stick(1, 0, true);
		for (let t = 0; t < 60 * 4; t++) {
			run = stepRun(run, gas, rules).run;
			const d = run.drive!;
			const bog = bogAt(d.x, d.z);
			const voice = deepSandWheelsVoice(d, bog, top);
			if (voice && !firstAudibleSpeed && voice.gain >= 0.25)
				firstAudibleSpeed = Math.hypot(d.vx, d.vz);
			if (voice && stormOut(whereabouts(run).x, whereabouts(run).z) < STORM.turn - 1)
				deepestGain = Math.max(deepestGain, voice.gain);
		}
		// You hear the sand grab while still near full speed, and it rises near full depth.
		expect(firstAudibleSpeed).toBeGreaterThan(entrySpeed * 0.85);
		expect(deepestGain).toBeGreaterThan(0.95);
	});
});

describe('deep sand boots (#3463)', () => {
	const takes = deepSandStepTakes();

	it('produces 4 distinct ~0.4 s takes with both a soft sink and a drag out, audible on phone speakers', () => {
		expect(takes).toHaveLength(DEEP_SAND_STEP_TAKES);
		const mid = Math.round(0.17 * SYNTH_RATE);
		for (const pcm of takes) {
			expect(pcm.length).toBe(Math.round(DEEP_SAND.step.seconds * SYNTH_RATE));
			let peak = 0;
			for (let i = 0; i < pcm.length; i++) {
				const v = Math.abs(pcm[i]!);
				expect(Number.isFinite(v)).toBe(true);
				if (v > peak) peak = v;
			}
			expect(peak).toBeGreaterThan(0.01);
			expect(peak).toBeLessThanOrEqual(0.9);
			// Clean fade at both ends.
			expect(Math.abs(pcm[0]!)).toBeLessThan(1e-4);
			expect(Math.abs(pcm[pcm.length - 1]!)).toBeLessThan(1e-4);
			// Both the initial sink and the drag-out tail carry audible energy.
			expect(rms(pcm, 0, mid)).toBeGreaterThan(0.005);
			expect(rms(pcm, mid, pcm.length)).toBeGreaterThan(0.005);
			// Loudness calibrated and clear on a phone speaker.
			const fullDb = loudness(pcm);
			const phoneDb = loudness(pcm, 300);
			expect(fullDb).toBeGreaterThan(DEEP_SAND.step.lufs - 1.5);
			expect(fullDb).toBeLessThan(DEEP_SAND.step.lufs + 1.5);
			expect(fullDb - phoneDb).toBeLessThan(3);
		}
		// Every pair of takes is distinct.
		for (let i = 0; i < takes.length; i++)
			for (let j = i + 1; j < takes.length; j++) {
				let diffSq = 0;
				for (let k = 0; k < takes[i]!.length; k++) {
					const d = takes[i]![k]! - takes[j]![k]!;
					diffSq += d * d;
				}
				expect(Math.sqrt(diffSq / takes[i]!.length)).toBeGreaterThan(0.005);
			}
	});

	it('never repeats the same take back to back, and weights landings and armour', () => {
		let state = DEEP_SAND_STEP_IDLE;
		let last = -1;
		for (let i = 0; i < 40; i++) {
			const next = deepSandStepPlay(state, fixed(0.3));
			expect(next.play.take).not.toBe(last);
			expect(next.play.take).toBeGreaterThanOrEqual(0);
			expect(next.play.take).toBeLessThan(DEEP_SAND_STEP_TAKES);
			last = next.play.take;
			state = next.state;
		}
		const stride = deepSandStepPlay(DEEP_SAND_STEP_IDLE, fixed(0.5)).play;
		const softLand = deepSandStepPlay(DEEP_SAND_STEP_IDLE, fixed(0.5), 3).play;
		const hardLand = deepSandStepPlay(DEEP_SAND_STEP_IDLE, fixed(0.5), 8).play;
		expect(softLand.gain).toBeGreaterThan(stride.gain);
		expect(hardLand.gain).toBeGreaterThan(softLand.gain);
		expect(softLand.rate).toBeLessThan(stride.rate);
		expect(hardLand.rate).toBeLessThan(softLand.rate);
		const armour = deepSandStepPlay(
			DEEP_SAND_STEP_IDLE,
			fixed(0.5),
			undefined,
			DEEP_SAND.step.armourWeight
		).play;
		expect(armour.gain).toBeGreaterThan(stride.gain);
		expect(armour.rate).toBeLessThan(stride.rate);
	});

	it('applies only to open deep sand, leaving firm sand and other surfaces untouched', () => {
		expect(deepSandStepAt(0.2, 'grass')).toBe(true);
		expect(deepSandStepAt(1, 'grass')).toBe(true);
		// Firm sand (bog === 0), Macross City, and Space stay untouched.
		expect(deepSandStepAt(0, 'grass')).toBe(false);
		// Broken glass, concrete, indoor floors and metal keep their own sounds.
		for (const s of ['concrete', 'glass', 'indoor', 'metal'] as const)
			expect(deepSandStepAt(1, s)).toBe(false);
	});
});
