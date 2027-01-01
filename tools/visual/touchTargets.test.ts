import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MIN_GAP, MIN_TARGET } from './touchLayout.ts';
import { MOMENTS, SCREENS, TOGETHER, TOP_TEXT, hudPage } from './touchTargets.ts';

// #4311: the browser half (`touchTargetFaults`, every place on every screen,
// turned) runs in `npm run a11y` (tools/a11y/a11y.ts), on CI's `ci build` job,
// which has the browser; the `ci fast` and sweep jobs have none. This is what
// it is built from.
describe(`the phone button check's cases (#4311, ${MIN_TARGET} px, ${MIN_GAP} px apart)`, () => {
	it('covers every place a friend stands', () => {
		expect(MOMENTS.map((m) => m.name)).toEqual(
			expect.arrayContaining([
				'fighter',
				'guardian',
				'Battloid',
				'on foot',
				'in a car',
				'on the Cyclone',
				'in the Cyclone armour'
			])
		);
	});

	it('covers small and large screens, upright and on their side', () => {
		expect(SCREENS.some((s) => s.width < s.height && s.width <= 320)).toBe(true);
		expect(SCREENS.some((s) => s.width < s.height && s.width >= 412)).toBe(true);
		expect(SCREENS.some((s) => s.width > s.height && s.height <= 320)).toBe(true);
		expect(SCREENS.some((s) => s.width > s.height && s.height >= 360)).toBe(true);
	});

	it('covers iPhones on their side, the home bar lifting the thumb column', () => {
		const barred = SCREENS.filter((s) => s.width > s.height && s.insets?.bottom === 21);
		expect(barred.some((s) => s.height < 350)).toBe(true);
		expect(barred.some((s) => s.height > 400)).toBe(true);
		expect(barred.some((s) => s.insets?.left && s.insets.right)).toBe(true);
	});

	it('compares every one of the top words, the empty tank with the mission text', () => {
		const used = new Set(TOGETHER.flatMap((t) => t.words));
		expect([...used].sort()).toEqual(Object.keys(TOP_TEXT).sort());
		expect(TOGETHER.some((t) => t.words.includes('mission') && t.words.includes('tank'))).toBe(
			true
		);
	});

	it("says the game's own words", () => {
		const hud = (file: string) =>
			readFileSync(resolve(import.meta.dirname, '../../src', file), 'utf8');
		// Read, not imported: these files use the DOM, whose types tools have not.
		expect(hud('ui/hud/storeHud.ts')).toContain("SHUT_HINT = 'Come back between waves.'");
		expect(TOP_TEXT.shut[1]).toContain('Come back between waves.');
		expect(hud('ui/hud/barrageAlert.ts')).toContain('Destroid barrage landing');
		expect(hud('core/earth/cells.ts')).toContain(`'${TOP_TEXT.tank[1]}'`);
	});

	it('shows only real buttons of the page, in a page with no game script', () => {
		const html = readFileSync(resolve(import.meta.dirname, '../../index.html'), 'utf8');
		for (const m of MOMENTS) {
			for (const id of m.shown) expect(html, `${m.name}: #${id}`).toContain(`id="${id}"`);
			const page = hudPage(m);
			expect(page).not.toContain('boot.ts');
			expect(page).toContain('dataset.prompts');
		}
	});
});
