import { describe, expect, it } from 'vitest';
import { createHintFade, HINT_FADE_MS, HINT_HOLD_MS } from './hintFade';

describe('the controls hint on a phone (#687)', () => {
	it('shows at the start, fades on twos, then goes', () => {
		const fade = createHintFade();
		expect(fade.stage('tilt', true, 0)).toBe('shown');
		expect(fade.stage('tilt', true, HINT_HOLD_MS - 1)).toBe('shown');
		expect(fade.stage('tilt', true, HINT_HOLD_MS)).toBe('fading');
		expect(fade.stage('tilt', true, HINT_HOLD_MS + HINT_FADE_MS)).toBe('gone');
		expect(fade.stage('tilt', true, 60_000)).toBe('gone');
	});

	it('comes back when the controls change: a mode, getting out, the lift', () => {
		const fade = createHintFade();
		fade.stage('fighter', true, 0);
		expect(fade.stage('fighter', true, 20_000)).toBe('gone');
		expect(fade.stage('foot', true, 20_000)).toBe('shown');
		expect(fade.stage('foot', true, 20_000 + HINT_HOLD_MS)).toBe('fading');
		expect(fade.stage('lift', true, 30_000)).toBe('shown');
	});

	it('holds while the HUD is hidden, so the title or the end screen never spends it', () => {
		const fade = createHintFade();
		fade.stage('tilt', false, 0);
		expect(fade.stage('tilt', false, 60_000)).toBe('shown');
		expect(fade.stage('tilt', true, 60_000)).toBe('shown');
		expect(fade.stage('tilt', true, 60_000 + HINT_HOLD_MS)).toBe('fading');
		// A restart pass: hidden for the end screen, then a fresh start.
		expect(fade.stage('tilt', false, 90_000)).toBe('shown');
		expect(fade.stage('tilt', true, 91_000)).toBe('shown');
	});
});
