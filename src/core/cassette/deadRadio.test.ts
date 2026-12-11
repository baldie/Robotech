import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { sample, newSprite } from '../smoke/system';
import {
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
			smoke: true
		});
	});

	it('lights the display only while it plays, and smokes only once destroyed', () => {
		expect(stereoLook('shelf')).toEqual({ stereo: true, display: false, smoke: false });
		expect(stereoLook('carried')).toEqual({ stereo: true, display: false, smoke: false });
		expect(stereoLook('playing', { played: true })).toEqual({
			stereo: true,
			display: true,
			smoke: false
		});
	});

	it('leaves a stereo that never played unharmed when the record store falls (#531)', () => {
		expect(stereoLook('silent', { played: false })).toEqual({
			stereo: true,
			display: false,
			smoke: false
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
			smoke: false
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
});
