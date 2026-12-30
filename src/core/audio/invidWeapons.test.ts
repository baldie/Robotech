import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oggSeconds } from '../../../tools/audio/sfx.checks';
import {
	INVID_WEAPON_CLIPS,
	INVID_WEAPON_CLIP_NAMES,
	INVID_WEAPON_SOUND,
	INVID_WEAPON_SPECS,
	alignCharge,
	chargeCue,
	chargeGainAt,
	invidWeaponGain,
	invidWeaponStereoLufs,
	shotCue,
	weaponFalloff
} from './invidWeapons';
import type { Ear } from './intruder';
import type { InvidWeaponKind } from '../earth/invidWeaponEvents';
import { DISCS } from '../earth/invidDiscs';
import { LIGHTS_MS } from '../earth/enforcer';
import { ROYAL } from '../earth/royal';
import { SOLDIER } from '../earth/soldier';

const SFX_DIR = resolve(import.meta.dirname, '../../../assets/audio/sfx');

const ear: Ear = {
	eye: { x: 0, y: 1.6, z: 0 },
	target: { x: 0, y: 1.6, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

describe('Invid weapon audio tuning (#3747)', () => {
	const ORDER: readonly InvidWeaponKind[] = [
		'soldierLaser',
		'scoutDiscs',
		'trooperDiscs',
		'royalGun',
		'enforcerChin',
		'enforcerBeam'
	];

	it('scales louder and lower strictly with Invid size for both shots and warnings', () => {
		for (let i = 1; i < ORDER.length; i++) {
			const smaller = INVID_WEAPON_SPECS[ORDER[i - 1]!];
			const bigger = INVID_WEAPON_SPECS[ORDER[i]!];
			expect(bigger.shot.lufs, `${ORDER[i]} shot louder than ${ORDER[i - 1]}`).toBeGreaterThan(
				smaller.shot.lufs
			);
			expect(bigger.shot.rate, `${ORDER[i]} shot lower than ${ORDER[i - 1]}`).toBeLessThan(
				smaller.shot.rate
			);
			expect(bigger.charge.lufs, `${ORDER[i]} charge louder than ${ORDER[i - 1]}`).toBeGreaterThan(
				smaller.charge.lufs
			);
			expect(bigger.charge.rate, `${ORDER[i]} charge lower than ${ORDER[i - 1]}`).toBeLessThan(
				smaller.charge.rate
			);
		}
	});

	it('places every charge warning above the Cyclone standing hum (-20 LUFS) without clipping', () => {
		for (const weapon of ORDER) {
			const { charge, shot } = INVID_WEAPON_SPECS[weapon];
			expect(charge.lufs).toBeGreaterThan(-20);
			// Peak at full near level stays safely under 0 dBFS on both codecs.
			const chargeGainDb =
				20 * Math.log10(invidWeaponGain('earth_invid_laser_powering_up', charge.lufs));
			expect(INVID_WEAPON_CLIPS.earth_invid_laser_powering_up.peakDb + chargeGainDb).toBeLessThan(
				-2
			);
			const shotGainDb = 20 * Math.log10(invidWeaponGain('invid_laser_1', shot.lufs));
			expect(INVID_WEAPON_CLIPS.invid_laser_1.peakDb + shotGainDb).toBeLessThan(-2);
			// Pitch stays high enough for midrange clarity on a phone speaker.
			expect(charge.rate).toBeGreaterThanOrEqual(0.75);
		}
	});

	it('accounts for mono upmix (+3.01 dB) on invid_laser_1 and keeps stereo on the charge warning', () => {
		expect(invidWeaponStereoLufs('invid_laser_1')).toBeCloseTo(
			INVID_WEAPON_CLIPS.invid_laser_1.lufs + 3.0103,
			3
		);
		expect(invidWeaponStereoLufs('earth_invid_laser_powering_up')).toBe(
			INVID_WEAPON_CLIPS.earth_invid_laser_powering_up.lufs
		);
	});

	it('lines up the end of the charge-up warning with the shot for every weapon duration', () => {
		const cases: readonly [InvidWeaponKind, number][] = [
			['soldierLaser', SOLDIER.laser.aimMs],
			['trooperDiscs', DISCS.warnMs],
			['royalGun', ROYAL.gun.warnMs],
			['enforcerChin', DISCS.warnMs],
			['enforcerBeam', LIGHTS_MS]
		];
		const clipS = INVID_WEAPON_CLIPS.earth_invid_laser_powering_up.seconds;
		for (const [weapon, chargeMs] of cases) {
			const rate = INVID_WEAPON_SPECS[weapon].charge.rate;
			const aligned = alignCharge(chargeMs, clipS, rate);
			// End of warning always lands right on the shot (delayS + playS === chargeS).
			expect(aligned.delayS + aligned.playS).toBeCloseTo(chargeMs / 1000, 6);
			// Playable warning gives plenty of time to react (> 0.8 s).
			expect(aligned.playS).toBeGreaterThan(0.8);
			// Buffer remainder from offsetS equals playS * rate.
			expect(clipS - aligned.offsetS).toBeCloseTo(aligned.playS * rate, 6);
		}
		// Enforcer beam (2100 ms) is longer than the clip -> delayed start, offset 0.
		const beam = alignCharge(LIGHTS_MS, clipS, INVID_WEAPON_SPECS.enforcerBeam.charge.rate);
		expect(beam.delayS).toBeGreaterThan(0.8);
		expect(beam.offsetS).toBe(0);
		// Enforcer chin (1080 ms) is slightly shorter than the clip at 0.82x -> immediate start, offset > 0.
		const chin = alignCharge(DISCS.warnMs, clipS, INVID_WEAPON_SPECS.enforcerChin.charge.rate);
		expect(chin.delayS).toBe(0);
		expect(chin.offsetS).toBeGreaterThan(0);
	});

	it('shapes disc bursts to short faded pulses and leaves single shots whole', () => {
		const burst = shotCue(
			{ weapon: 'trooperDiscs', at: { x: 0, y: 2, z: 10 }, burst: true },
			ear,
			() => 0.5
		)!;
		expect(burst.durationS).toBeCloseTo(
			INVID_WEAPON_SOUND.burstHoldS + INVID_WEAPON_SOUND.burstFadeOutS,
			6
		);
		expect(burst.durationS!).toBeLessThan(0.5);
		expect(burst.fadeOutS).toBe(INVID_WEAPON_SOUND.burstFadeOutS);

		const single = shotCue(
			{ weapon: 'enforcerBeam', at: { x: 0, y: 7, z: 20 }, burst: false },
			ear,
			() => 0.5
		)!;
		expect(single.durationS).toBeUndefined();
		expect(single.rate).toBeCloseTo(INVID_WEAPON_SPECS.enforcerBeam.shot.rate, 6);
	});

	it('falls off with distance, pans to the shooter side, and drops out of earshot', () => {
		const spec = INVID_WEAPON_SPECS.soldierLaser.charge;
		expect(weaponFalloff(0, spec)).toBe(1);
		expect(weaponFalloff(spec.near, spec)).toBe(1);
		expect(weaponFalloff(spec.near + spec.halfAt, spec)).toBeCloseTo(0.5, 4);
		expect(weaponFalloff(spec.far, spec)).toBe(0);
		expect(chargeGainAt('soldierLaser', spec.far + 1)).toBe(0);

		const right = chargeCue(
			{ weapon: 'trooperDiscs', at: { x: 20, y: 2, z: 0 }, chargeMs: DISCS.warnMs },
			ear
		)!;
		const left = chargeCue(
			{ weapon: 'trooperDiscs', at: { x: -20, y: 2, z: 0 }, chargeMs: DISCS.warnMs },
			ear
		)!;
		expect(right.pan).toBeGreaterThan(0.5);
		expect(left.pan).toBeLessThan(-0.5);
		expect(
			chargeCue(
				{ weapon: 'soldierLaser', at: { x: 0, y: 2, z: 300 }, chargeMs: SOLDIER.laser.aimMs },
				ear
			)
		).toBeNull();
	});

	it.each(INVID_WEAPON_CLIP_NAMES)(
		'ships %s as non-empty .ogg and .m4a matching measured length',
		(name) => {
			for (const ext of ['ogg', 'm4a'] as const) {
				const file = join(SFX_DIR, `${name}.${ext}`);
				expect(existsSync(file)).toBe(true);
				expect(statSync(file).size).toBeGreaterThan(1024);
			}
			const ogg = readFileSync(join(SFX_DIR, `${name}.ogg`));
			expect(Math.abs(oggSeconds(ogg) - INVID_WEAPON_CLIPS[name].seconds)).toBeLessThan(0.02);
		}
	);
});
