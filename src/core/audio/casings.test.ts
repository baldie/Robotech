import { describe, expect, it } from 'vitest';
import { CASINGS, CASINGS_IDLE, pickGunBrass, stepCasings, type CasingInput } from './casings';

function baseInput(overrides: Partial<CasingInput> = {}): CasingInput {
	return {
		nowMs: 1000,
		fired: 0,
		form: 'guardian',
		inCity: true,
		heightM: 4,
		surface: 'concrete',
		...overrides
	};
}

describe('pickGunBrass', () => {
	it('opts in on on, 1, or true and stays off otherwise', () => {
		expect(pickGunBrass('')).toBe(false);
		expect(pickGunBrass('?gunbrass=off')).toBe(false);
		expect(pickGunBrass('?gunbrass=on')).toBe(true);
		expect(pickGunBrass('?gunbrass=1')).toBe(true);
		expect(pickGunBrass('?gunbrass=true')).toBe(true);
		expect(pickGunBrass('?gunbrass=ON')).toBe(true);
	});
});

describe('stepCasings', () => {
	it('emits 3 to 5 staggered pings when releasing the trigger in Guardian or Battloid under 25 m', () => {
		const rnd = () => 0.5;
		let s = CASINGS_IDLE;
		const r1 = stepCasings(s, baseInput({ nowMs: 1000, fired: 2, form: 'guardian' }), rnd);
		expect(r1.play).toBeNull();
		s = r1.state;
		const r2 = stepCasings(s, baseInput({ nowMs: 1060, fired: 2, form: 'guardian' }), rnd);
		expect(r2.play).toBeNull();
		s = r2.state;
		// Trigger released after burstReleaseMs
		const r3 = stepCasings(
			s,
			baseInput({ nowMs: 1060 + CASINGS.burstReleaseMs, fired: 0, form: 'guardian' }),
			rnd
		);
		expect(r3.play).not.toBeNull();
		expect(r3.play!.pings.length).toBeGreaterThanOrEqual(CASINGS.pingsMin);
		expect(r3.play!.pings.length).toBeLessThanOrEqual(CASINGS.pingsMax);
		// Pings are strictly staggered in time
		for (let i = 1; i < r3.play!.pings.length; i++) {
			expect(r3.play!.pings[i]!.delayS).toBeGreaterThan(r3.play!.pings[i - 1]!.delayS);
		}
	});

	it('works in Battloid mode as well as Guardian', () => {
		const rnd = () => 0.4;
		const s = stepCasings(
			CASINGS_IDLE,
			baseInput({ nowMs: 500, fired: 3, form: 'battloid' }),
			rnd
		).state;
		const res = stepCasings(
			s,
			baseInput({ nowMs: 500 + CASINGS.burstReleaseMs, fired: 0, form: 'battloid' }),
			rnd
		);
		expect(res.play).not.toBeNull();
		expect(res.play!.surface).toBe('concrete');
	});

	it('stays silent in Fighter mode, in space, or at/above 25 m', () => {
		const rnd = () => 0.5;
		for (const bad of [
			baseInput({ form: 'fighter', fired: 3 }),
			baseInput({ inCity: false, fired: 3 }),
			baseInput({ heightM: 25, fired: 3 }),
			baseInput({ heightM: 40, fired: 3 })
		]) {
			const s1 = stepCasings(CASINGS_IDLE, bad, rnd);
			expect(s1.play).toBeNull();
			expect(s1.state.firing).toBe(false);
		}
		// Ensure an eligible burst actually sets firing=true so this test fails on stub
		const ok = stepCasings(CASINGS_IDLE, baseInput({ fired: 2 }), rnd);
		expect(ok.state.firing).toBe(true);
	});

	it('damps gain and brightness on grass compared to concrete', () => {
		const rnd = () => 0.5;
		const sConcrete = stepCasings(
			CASINGS_IDLE,
			baseInput({ nowMs: 1000, fired: 3, surface: 'concrete' }),
			rnd
		).state;
		const concrete = stepCasings(
			sConcrete,
			baseInput({ nowMs: 1000 + CASINGS.burstReleaseMs, fired: 0, surface: 'concrete' }),
			rnd
		).play;

		const sGrass = stepCasings(
			CASINGS_IDLE,
			baseInput({ nowMs: 1000, fired: 3, surface: 'grass' }),
			rnd
		).state;
		const grass = stepCasings(
			sGrass,
			baseInput({ nowMs: 1000 + CASINGS.burstReleaseMs, fired: 0, surface: 'grass' }),
			rnd
		).play;

		expect(concrete).not.toBeNull();
		expect(grass).not.toBeNull();
		expect(grass!.surface).toBe('grass');
		expect(grass!.gain).toBeLessThan(concrete!.gain);
		expect(grass!.pings[0]!.brightness).toBeLessThan(concrete!.pings[0]!.brightness);
		expect(grass!.pings[0]!.freqHz).toBeLessThan(concrete!.pings[0]!.freqHz);
	});

	it('rate-limits cascades with cooldownMs', () => {
		const rnd = () => 0.5;
		let s = stepCasings(CASINGS_IDLE, baseInput({ nowMs: 1000, fired: 2 }), rnd).state;
		const first = stepCasings(
			s,
			baseInput({ nowMs: 1000 + CASINGS.burstReleaseMs, fired: 0 }),
			rnd
		);
		expect(first.play).not.toBeNull();
		s = first.state;
		// Second burst immediately within cooldown
		const t2 = 1000 + CASINGS.burstReleaseMs + 20;
		s = stepCasings(s, baseInput({ nowMs: t2, fired: 2 }), rnd).state;
		const second = stepCasings(s, baseInput({ nowMs: t2 + CASINGS.burstReleaseMs, fired: 0 }), rnd);
		expect(second.play).toBeNull();
	});
});
