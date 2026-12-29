import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { miaPrompt, miaScreenShown, miaWaitLine } from './mia';

describe('the MIA prompt (#441)', () => {
	it('names the press for the device in hand', () => {
		expect(miaPrompt('touch')).toBe('Tap to try again');
		expect(miaPrompt('mouse')).toBe('Press F to try again');
		expect(miaPrompt('gamepad')).toMatch(/^Press \S+ to try again$/);
	});
});

describe('the MIA screen of a world of several (#3032)', () => {
	const wait = { lostAt: null, watching: null, many: false, cleared: false } as const;

	it('says when they are back, whom they watch, and the press for the next one', () => {
		expect(miaWaitLine(wait, 'touch')).toBe('Back in when the wave is cleared');
		expect(miaWaitLine({ ...wait, cleared: true }, 'touch')).toBe('Coming back in');
		const watching = { ...wait, watching: 'Ben' };
		expect(miaWaitLine(watching, 'touch')).toBe('Watching Ben · back in when the wave is cleared');
		const many = { ...watching, many: true };
		expect(miaWaitLine(many, 'touch')).toMatch(/ · tap for the next$/);
		expect(miaWaitLine(many, 'mouse')).toMatch(/ · F for the next$/);
		expect(miaWaitLine(many, 'gamepad')).toMatch(/ · \S+ for the next$/);
	});

	it('says the world is lost, and at which wave, over all else', () => {
		expect(miaWaitLine({ ...wait, watching: 'Ben', lostAt: 3 }, 'touch')).toBe(
			'World lost at wave 3'
		);
	});
});

describe('the MIA screen hides the HUD (#1286)', () => {
	it('covers it from the panel on, not in the slow motion or the run', () => {
		expect(miaScreenShown(null)).toBe(false);
		expect(miaScreenShown('slow')).toBe(false);
		expect(miaScreenShown('panel')).toBe(true);
		expect(miaScreenShown('stamped')).toBe(true);
	});

	const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf-8');
	const css = readFileSync(new URL('../../style.css', import.meta.url), 'utf-8');
	const rule = css.match(
		/((?:body\.mia-screen[^,{]*,\s*)*body\.mia-screen[^,{]*)\{\s*visibility: hidden;/
	);
	const hidden = rule?.[1] ?? '';

	it('hides every instrument, mark and button of the page under it', () => {
		const buttons = [...html.matchAll(/<button id="([a-z-]+)"/g)]
			.map((m) => m[1])
			.filter(
				(id) =>
					![
						'music',
						// Player-supplied local music (#3581), in the menu too.
						'own-music-pick',
						'own-music-allow',
						'own-music-files',
						'own-music-reset',
						'sound',
						'experiments-reload',
						// The Graphics section's (#2445), in the menu too.
						'graphics-reload',
						'experiments-lock',
						// The Dev section's (#2024, #2122, #2160), in the menu too.
						'start-biome',
						'perf-capture',
						'dev-reload',
						'build',
						'resume',
						'crash-clear',
						// In the menu, as Resume (#1590, #2213, #2913).
						'end-run',
						'skip-opening',
						'leave-world'
					].includes(id!)
			);
		const hud = [
			'instruments',
			'sight',
			'reticle',
			'fps',
			'carried',
			'repair-ring',
			'repair-radial'
		];
		for (const id of [...buttons, ...hud]) expect(hidden).toContain(`#${id}`);
		for (const id of ['radar', 'target', 'lock', 'waves', 'pickup-word', 'machine-mark'])
			expect(hidden).toContain(`#${id}`);
	});

	it('keeps MENU on touch, the one way to the menu without a keyboard', () => {
		expect(hidden).toContain('body.mia-screen:not(.mia-touch) #menu');
	});
});
