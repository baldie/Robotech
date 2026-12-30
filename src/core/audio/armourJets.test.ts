import { describe, expect, it } from 'vitest';
import { ARMOUR, createArmour, type Armour } from '../drive/armour';
import type { Drive } from '../drive/drive';
import {
	ARMOUR_BURN_CLIP,
	ARMOUR_JETS,
	ARMOUR_JETS_LOOP_CLIP,
	ARMOUR_JUMP_CLIPS,
	ARMOUR_JUMP_CLIP_NAMES,
	armourBurnGain,
	armourGlideGain,
	armourJumpCue,
	pickArmourJetsSound,
	pickArmourJump
} from './armourJets';

const stood = (more: Partial<Armour> = {}): Armour => ({
	...createArmour(),
	k: 1,
	up: true,
	...more
});

const drive = (
	more: Partial<Pick<Drive, 'vx' | 'vz' | 'dead' | 'armour'>> = {}
): Pick<Drive, 'vx' | 'vz' | 'dead' | 'armour'> => ({
	vx: 0,
	vz: 0,
	dead: false,
	armour: stood(),
	...more
});

describe("the Cyclone armour's back jets (#3449)", () => {
	describe('armourGlideGain', () => {
		const fullGain = 10 ** ((ARMOUR_JETS.lufs.glide - ARMOUR_JETS_LOOP_CLIP.lufs) / 20);

		it('is silent when not gliding, folding, dead, or off the bike', () => {
			expect(armourGlideGain(null)).toBe(0);
			expect(armourGlideGain(undefined)).toBe(0);
			expect(armourGlideGain(drive({ vx: 16 }))).toBe(0);
			expect(armourGlideGain(drive({ vx: 16, dead: true, armour: stood({ hover: true }) }))).toBe(
				0
			);
			expect(
				armourGlideGain(drive({ vx: 16, armour: { ...stood({ hover: true }), k: 0.7 } }))
			).toBe(0);
			expect(
				armourGlideGain(drive({ vx: 16, armour: { ...stood({ hover: true }), up: false } }))
			).toBe(0);
		});

		it('reaches full glide gain at jog speed and above, and scales down as it coasts out', () => {
			const atSprint = armourGlideGain(
				drive({ vx: ARMOUR.legs.sprint, armour: stood({ hover: true }) })
			);
			const atJog = armourGlideGain(drive({ vx: ARMOUR.legs.jog, armour: stood({ hover: true }) }));
			const slowing = armourGlideGain(
				drive({ vx: ARMOUR.legs.jog / 2, armour: stood({ hover: true }) })
			);
			expect(atSprint).toBeCloseTo(fullGain, 6);
			expect(atJog).toBeCloseTo(fullGain, 6);
			expect(slowing).toBeCloseTo(fullGain / 2, 6);
			// Diagonal velocity uses planar speed, not a single axis.
			const diag = ARMOUR.legs.jog / Math.SQRT2;
			expect(
				armourGlideGain(drive({ vx: diag, vz: diag, armour: stood({ hover: true }) }))
			).toBeCloseTo(fullGain, 6);
		});
	});

	describe('armourBurnGain', () => {
		it('is full while the thrusters push, and silent once spent, dead, folding or on the bike', () => {
			const full = 10 ** ((ARMOUR_JETS.lufs.burn - ARMOUR_BURN_CLIP.lufs) / 20);
			const burnMs = ARMOUR.jump.burnMs;
			expect(armourBurnGain(drive({ armour: stood({ burnMs }) }))).toBeCloseTo(full, 6);
			expect(armourBurnGain(drive({ armour: stood({ burnMs: 1 }) }))).toBeCloseTo(full, 6);
			expect(armourBurnGain(null)).toBe(0);
			expect(armourBurnGain(drive())).toBe(0);
			expect(armourBurnGain(drive({ dead: true, armour: stood({ burnMs }) }))).toBe(0);
			expect(armourBurnGain(drive({ armour: stood({ burnMs, k: 0.7 }) }))).toBe(0);
			expect(armourBurnGain(drive({ armour: stood({ burnMs, up: false }) }))).toBe(0);
		});

		it('sits between the glide and the kick', () => {
			const { glide, burn, jump } = ARMOUR_JETS.lufs;
			expect(burn).toBeGreaterThan(glide);
			expect(burn).toBeLessThan(jump);
		});
	});

	describe('pickArmourJump', () => {
		it('returns null for an empty list and the lone take when only one exists', () => {
			expect(pickArmourJump([], null, 0)).toBeNull();
			expect(pickArmourJump(['earth_armour_jump'], 'earth_armour_jump', 7)).toBe(
				'earth_armour_jump'
			);
		});

		it('never repeats back to back when several takes are available', () => {
			const takes = ['earth_armour_jump_1', 'earth_armour_jump_2'] as const;
			let last: (typeof takes)[number] | null = null;
			// Even with identical pick numbers (e.g. same parity ticks), it alternates.
			for (const pick of [0, 0, 2, 4, 1, 1, -3, -3, 10]) {
				const next: (typeof takes)[number] = pickArmourJump(takes, last, pick)!;
				expect(next).not.toBe(last);
				last = next;
			}
		});
	});

	describe('armourJumpCue', () => {
		it('picks the shipped jump clip at the target LUFS gain', () => {
			const cue = armourJumpCue(null, 42);
			expect(ARMOUR_JUMP_CLIP_NAMES).toContain(cue.clip);
			expect(cue.gain).toBeCloseTo(
				10 ** ((ARMOUR_JETS.lufs.jump - ARMOUR_JUMP_CLIPS[cue.clip].lufs) / 20),
				6
			);
		});
	});

	describe('pickArmourJetsSound', () => {
		it('defaults on and honours ?armourjets=off|0|false', () => {
			expect(pickArmourJetsSound('')).toBe(true);
			expect(pickArmourJetsSound('?armourjets=on')).toBe(true);
			expect(pickArmourJetsSound('?armourjets=off')).toBe(false);
			expect(pickArmourJetsSound('?armourjets=0')).toBe(false);
			expect(pickArmourJetsSound('?armourjets=false')).toBe(false);
		});
	});
});
