import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFlightInput } from '../../render/devices/flightInput';
import { createMia, miaPrompt, miaScreenShown, miaWaitLine } from './mia';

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

	it('the score they made together is up with it, before the lobby (#4494)', () => {
		const score = '12,034 points · 12 down · 3:05';
		expect(miaWaitLine({ ...wait, lostAt: 3, score }, 'touch')).toBe(
			`World lost at wave 3 · ${score}`
		);
		expect(miaWaitLine({ ...wait, score }, 'touch')).toBe('Back in when the wave is cleared');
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
						// Player-supplied local music (#3581, #3744), in the menu too.
						'own-music-pick',
						'own-music-folder',
						'own-music-allow',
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
						'leave-world',
						// The title's (#4495, #4496), gone before any run.
						'campaign',
						'mp-new',
						'title-scores-btn'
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

describe('releases on-foot pointer lock on MIA (#3757)', () => {
	afterEach(() => vi.unstubAllGlobals());

	class FakeEl {
		id = '';
		className = '';
		textContent = '';
		innerHTML = '';
		readonly classList = { toggle: () => {} };
		readonly listeners = new Map<string, () => void>();
		setAttribute() {}
		append() {}
		addEventListener(type: string, fn: () => void) {
			this.listeners.set(type, fn);
		}
	}

	it('exits pointer lock when dying on foot (single player and multiplayer watching)', () => {
		const canvas = Object.assign(new EventTarget(), {
			getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
			focus() {
				page.activeElement = canvas;
			},
			requestPointerLock() {
				page.pointerLockElement = canvas;
				page.dispatchEvent(new Event('pointerlockchange'));
				return Promise.resolve();
			}
		});
		const page = Object.assign(new EventTarget(), {
			activeElement: canvas as unknown,
			hidden: false,
			hasFocus: () => true,
			pointerLockElement: null as unknown,
			exitPointerLock: vi.fn(() => {
				page.pointerLockElement = null;
				page.dispatchEvent(new Event('pointerlockchange'));
			}),
			createElement: () => new FakeEl(),
			createElementNS: () => new FakeEl(),
			body: new FakeEl()
		});
		vi.stubGlobal('document', page);
		vi.stubGlobal('window', new EventTarget());
		vi.stubGlobal('navigator', { getGamepads: () => [] });

		const input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		const onRetry = vi.fn();
		const mia = createMia(new FakeEl() as unknown as HTMLElement, onRetry);

		input.setMode('foot');
		expect(page.pointerLockElement).toBe(canvas);

		// Dying on foot releases the lock immediately.
		mia.update(0, 'mouse', false);
		expect(page.pointerLockElement).toBeNull();
		expect(page.exitPointerLock).toHaveBeenCalledTimes(1);

		// Multiplayer watching after re-locking also releases the lock.
		mia.update(null, 'mouse', false);
		canvas.requestPointerLock();
		expect(page.pointerLockElement).toBe(canvas);
		mia.update(3000, 'mouse', false, {
			lostAt: null,
			watching: 'Ben',
			many: true,
			cleared: false
		});
		expect(page.pointerLockElement).toBeNull();
		expect(page.exitPointerLock).toHaveBeenCalledTimes(2);

		input.dispose();
	});
});
