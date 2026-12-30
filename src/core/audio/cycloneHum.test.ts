import { describe, expect, it } from 'vitest';
import { engineOn } from '../drive';
import type { Scout } from '../earth/scout';
import {
	ENGINE_OFF,
	GLASS,
	HUM,
	NOTICED_HUM,
	STOPPED,
	engineHeard,
	failStart,
	humMix,
	noticedMix,
	noticing,
	pickNoticedHum,
	stepSpool,
	type EngineHeard,
	type Spool
} from './cycloneHum';

const DT = 1 / 60;

/** `s` after `seconds` of `engine`. */
function after(s: Spool, engine: EngineHeard['engine'], seconds: number): Spool {
	for (let t = 0; t < seconds; t += DT) s = stepSpool(s, engine, DT);
	return s;
}

describe("the Cyclone's hum (#2904)", () => {
	it('plays on foot while you are noticed, unless switched off', () => {
		expect(pickNoticedHum('')).toBe(true);
		expect(pickNoticedHum('?noticedhum=off')).toBe(false);
	});

	it('starts, idles, rises with speed and dies', () => {
		const hum = GLASS;
		const half = after(STOPPED, 'on', hum.startS / 2);
		expect(half.up).toBeGreaterThan(0.3);
		expect(half.up).toBeLessThan(0.7);
		const idle = after(half, 'on', hum.startS);
		expect(idle.up).toBe(1);

		const mix = (speed: number, boost = 0, up = 1) => humMix({ speed, boost }, up);
		for (const [low, high] of [
			[mix(0), mix(0.5)],
			[mix(0.5), mix(1)],
			[mix(1), mix(1, 1)],
			[mix(0, 0, 0.2), mix(0)]
		] as const) {
			expect(high.hz).toBeGreaterThan(low.hz);
			expect(high.pulseHz).toBeGreaterThan(low.pulseHz);
		}
		expect(mix(1).gain).toBeGreaterThan(mix(0).gain);
		expect(mix(0, 0, 0).gain).toBe(0);
		// Running down, the pulse cuts deeper: it falters.
		expect(mix(0, 0, 0.2).pulseDepth).toBeGreaterThan(mix(0).pulseDepth);

		expect(after(idle, 'dying', hum.dieS * 0.8).up).toBeGreaterThan(0);
		expect(after(idle, 'dying', hum.dieS + 0.1).up).toBe(0);
	});

	it('is Glass: slow to come in and slow to die (#3307)', () => {
		expect(after(STOPPED, 'on', 1.4).up).toBeLessThan(1);
		expect(after(STOPPED, 'on', 1.7).up).toBe(1);
		const on: Spool = { up: 1, was: 'on' };
		expect(after(on, 'dying', 2.6).up).toBeGreaterThan(0);
		expect(after(on, 'dying', 2.9).up).toBe(0);
	});

	it('stops quickly when its rider gets off, and goes on dying if it already was', () => {
		const on: Spool = { up: 1, was: 'on' };
		expect(after(on, 'off', HUM.stopS + 0.1).up).toBe(0);
		const dying = after(on, 'dying', GLASS.dieS / 5);
		expect(after(dying, 'off', HUM.stopS + 0.1).up).toBeGreaterThan(0.3);
	});

	it('comes a little way up and falls back with nothing in the tank', () => {
		const tried = failStart(STOPPED);
		const most = after(tried, 'off', HUM.fail.upS);
		expect(most.up).toBeCloseTo(HUM.fail.to, 1);
		const done = after(tried, 'off', HUM.fail.upS + HUM.fail.downS + 0.1);
		expect(done).toEqual(STOPPED);
		// A cell poured in, it starts as ever.
		expect(after(most, 'on', GLASS.startS)).toEqual({ up: 1, was: 'on' });
	});

	it('follows the Cyclone alone', () => {
		const d = { vx: 3, vz: 4, boost: 0.5 };
		expect(engineHeard({ ...d, cls: 'cyclone' }, true, 10)).toEqual({
			engine: 'on',
			speed: 0.5,
			boost: 0.5
		});
		const dry = { ...d, cls: 'cyclone', dead: false, dry: true, seat: 'driver' } as const;
		expect(engineHeard(dry, engineOn(dry), 10).engine).toBe('dying');
		expect(engineHeard({ ...d, cls: 'car' }, true, 10)).toBe(ENGINE_OFF);
		expect(engineHeard(null, true, 10)).toBe(ENGINE_OFF);
	});

	it('says how far you are noticed by whichever Invid makes the most of you', () => {
		const scout = (
			state: string,
			sees = false,
			left = 1,
			extra: Partial<Scout> & { seeMs?: number } = {}
		) =>
			({
				...extra,
				alert: { state, sees, ...(extra.seeMs !== undefined ? { seeMs: extra.seeMs } : {}) },
				health: { max: 1, left }
			}) as unknown as Scout;
		expect(noticing(undefined)).toBe(0);
		expect(noticing([scout('unaware')])).toBe(0);
		const glimpse = noticing([scout('unaware', true)]);
		const building = noticing([scout('unaware', true, 1, { seeMs: 250 })]);
		const looking = noticing([scout('unaware', true), scout('heard')]);
		const peeking = noticing([
			scout('heard', false, 1, { mind: { peek: 3 } as unknown as Scout['mind'] })
		]);
		const peekSeen = noticing([
			scout('heard', true, 1, { seeMs: 125, mind: { peek: 3 } as unknown as Scout['mind'] })
		]);
		expect(glimpse).toBeGreaterThan(0);
		expect(building).toBeGreaterThan(glimpse);
		expect(building).toBeLessThan(1);
		expect(looking).toBeGreaterThan(glimpse);
		expect(peeking).toBeGreaterThan(looking);
		expect(peekSeen).toBeGreaterThan(peeking);
		expect(peekSeen).toBeLessThan(1);
		expect(noticing([scout('heard'), scout('spotted')])).toBe(1);
		expect(noticing([scout('spotted', true, 0)])).toBe(0);
		// Every Invid kind scales its glimpse against its own spot time: a fast Trooper climbs further in 200 ms than a slow Enforcer.
		expect(
			noticing([scout('unaware', true, 1, { kind: 'shockTrooper', seeMs: 200 })])
		).toBeGreaterThan(noticing([scout('unaware', true, 1, { kind: 'enforcer', seeMs: 200 })]));
	});

	it('gives the noticed hum its own lower kin of Glass that rises with suspicion (#3468)', () => {
		expect(noticedMix(0).gain).toBe(0);
		const low = noticedMix(0.3);
		const mid = noticedMix(0.6);
		const full = noticedMix(1);
		for (const [a, b] of [
			[low, mid],
			[mid, full]
		] as const) {
			expect(b.hz).toBeGreaterThan(a.hz);
			expect(b.cutoff).toBeGreaterThan(a.cutoff);
			expect(b.pulseHz).toBeGreaterThan(a.pulseHz);
			expect(b.pulseDepth).toBeGreaterThan(a.pulseDepth);
			expect(b.gain).toBeGreaterThan(a.gain);
		}
		// One octave under Glass's idle (294 Hz -> 147 Hz), darker than the engine, with 2x partials for phone speakers.
		expect(NOTICED_HUM.hz[0]).toBe(GLASS.hz[0] / 2);
		expect(NOTICED_HUM.hz[1]).toBeLessThan(GLASS.hz[0]);
		expect(NOTICED_HUM.cutoff[1]).toBeLessThan(GLASS.cutoff[0]);
		expect(NOTICED_HUM.partials.some((p) => p.ratio === 2)).toBe(true);
	});
});
