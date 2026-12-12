import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { sample, newSprite } from '../smoke/system';
import {
	crackedLevel,
	CRACKED,
	crackPattern,
	createRadioSmoke,
	DEAD_RADIO,
	pickDeadRadio,
	pickRadioShow,
	stereoLook
} from './deadRadio';

describe('The dead radio (#787)', () => {
	it('is on unless the link says deadradio=off', () => {
		expect(pickDeadRadio('')).toBe(true);
		expect(pickDeadRadio('?deadradio=on')).toBe(true);
		expect(pickDeadRadio('?deadradio=off')).toBe(false);
		expect(pickDeadRadio('?deadradio=0')).toBe(false);
	});

	it('draws the stereo destroyed or playing for a capture only when asked', () => {
		expect(pickRadioShow('')).toBeNull();
		expect(pickRadioShow('?radioshow=dead')).toEqual({ phase: 'silent', played: true });
		expect(pickRadioShow('?radioshow=playing')).toEqual({ phase: 'playing', played: true });
	});

	it('keeps a destroyed stereo on its desk, its display dark and smoking', () => {
		expect(stereoLook('silent', { played: true })).toEqual({
			stereo: true,
			display: false,
			smoke: true,
			cracked: true
		});
	});

	it('lights the display only while it plays, and smokes only once destroyed', () => {
		expect(stereoLook('shelf')).toEqual({
			stereo: true,
			display: false,
			smoke: false,
			cracked: false
		});
		expect(stereoLook('carried')).toEqual({
			stereo: true,
			display: false,
			smoke: false,
			cracked: false
		});
		expect(stereoLook('playing', { played: true })).toEqual({
			stereo: true,
			display: true,
			smoke: false,
			cracked: false
		});
	});

	it('leaves a stereo that never played unharmed when the record store falls (#531)', () => {
		expect(stereoLook('silent', { played: false })).toEqual({
			stereo: true,
			display: false,
			smoke: false,
			cracked: false
		});
	});

	it('takes the stereo with its building when the building comes down (#454, #581)', () => {
		for (const phase of ['shelf', 'carried', 'playing', 'silent'] as const)
			expect(stereoLook(phase, { played: true, fallen: true }).stereo).toBe(false);
	});

	it('with deadradio=off, a destroyed stereo vanishes as before', () => {
		expect(stereoLook('silent', { played: true, dead: false })).toEqual({
			stereo: false,
			display: false,
			smoke: false,
			cracked: false
		});
		expect(stereoLook('playing', { played: true, dead: false }).display).toBe(true);
	});

	it('smokes in a thin steady plume for as long as it is on, rising out of the box', () => {
		const smoke = createRadioSmoke(seeded(787));
		const at = { x: 10, y: 1.2, z: -4 };
		let now = 0;
		smoke.frame(false, at, now);
		expect(smoke.busy).toBe(false);
		// Ten minutes of frames: it never stops, and never passes its cap.
		const counts: number[] = [];
		for (let i = 0; i < 600 * 30; i++) {
			now += 1 / 30;
			smoke.frame(true, at, now);
			if (i % 300 === 299) counts.push(smoke.system.liveCount);
		}
		expect(Math.min(...counts.slice(1))).toBeGreaterThanOrEqual(DEAD_RADIO.puffs * 0.6);
		expect(Math.max(...counts)).toBeLessThanOrEqual(DEAD_RADIO.puffs);
		// Every puff over the source, close round it: a thin plume, not a cloud.
		const s = newSprite();
		for (let i = 0; i < smoke.system.liveCount; i++) {
			sample(smoke.system, smoke.system.live[i]!, now, s);
			expect(s.y).toBeGreaterThanOrEqual(at.y - 0.05);
			// Under a shop's ceiling: about 1.5 m of climb at most.
			expect(s.y - at.y).toBeLessThan(1.7);
			expect(Math.hypot(s.x - at.x, s.z - at.z)).toBeLessThan(0.7);
			expect(s.radius).toBeLessThan(0.55);
		}
	});

	it('lets every puff go when a new run starts (its clock goes back)', () => {
		const smoke = createRadioSmoke(seeded(1));
		const at = { x: 0, y: 1, z: 0 };
		for (let t = 0; t < 10; t += 0.05) smoke.frame(true, at, t);
		expect(smoke.busy).toBe(true);
		smoke.frame(false, at, 0);
		expect(smoke.busy).toBe(false);
	});

	it('cracks the display of a destroyed stereo only (#819)', () => {
		expect(stereoLook('silent', { played: true }).cracked).toBe(true);
		expect(stereoLook('playing', { played: true }).cracked).toBe(false);
		expect(stereoLook('silent', { played: false }).cracked).toBe(false);
		expect(stereoLook('silent', { played: true, fallen: true }).cracked).toBe(false);
	});

	it('stutters its letters the same way every time: from the seed and the run clock alone', () => {
		const a = Array.from({ length: 2000 }, (_, i) => crackedLevel(i * 17));
		const b = Array.from({ length: 2000 }, (_, i) => crackedLevel(i * 17));
		expect(a).toEqual(b);
		// Another seed stutters otherwise.
		const c = Array.from({ length: 2000 }, (_, i) => crackedLevel(i * 17, 1));
		expect(c).not.toEqual(a);
	});

	it('is dim most of the time, with brief irregular bursts of on and off', () => {
		const step = 10;
		const levels = Array.from({ length: (10 * 60 * 1000) / step }, (_, i) =>
			crackedLevel(i * step)
		);
		const share = (f: (l: number) => boolean) => levels.filter(f).length / levels.length;
		// Dim the most of the time; lit a small share (calm beside the smoke).
		expect(share((l) => l === CRACKED.dim)).toBeGreaterThan(0.75);
		const lit = share((l) => l === 1);
		expect(lit).toBeGreaterThan(0.02);
		expect(lit).toBeLessThan(0.15);
		// Bursts come irregularly: the gaps between them are not all the same.
		const starts: number[] = [];
		for (let i = 1; i < levels.length; i++)
			if (levels[i - 1] === CRACKED.dim && levels[i] !== CRACKED.dim) starts.push(i * step);
		const gaps = starts.slice(1).map((t, i) => t - starts[i]!);
		expect(new Set(gaps.map((g) => Math.round(g / 100))).size).toBeGreaterThan(5);
		// Never brighter than it was while it played, never below dark.
		expect(Math.max(...levels)).toBeLessThanOrEqual(1);
		expect(Math.min(...levels)).toBeGreaterThanOrEqual(0);
	});

	it('lays the same crack pattern over the glass every run, inside the glass', () => {
		const cracks = crackPattern();
		expect(cracks).toEqual(crackPattern());
		expect(cracks.length).toBeGreaterThanOrEqual(10);
		for (const c of cracks)
			for (const v of [c.x0, c.y0, c.x1, c.y1]) {
				expect(v).toBeGreaterThanOrEqual(0);
				expect(v).toBeLessThanOrEqual(1);
			}
	});
});
