import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MpClient } from '../../core/net/mp/client';
import { idleLine, worldMenu, WORLD_MENU_TITLE } from './worldMenu';

describe('the menu in a shared world (#3029)', () => {
	it('never says the game is paused', () => {
		expect(WORLD_MENU_TITLE).not.toBe('');
		expect(WORLD_MENU_TITLE).not.toMatch(/pause/i);
	});
	it('says nothing of idling until the room warns, then the time left and how to stay', () => {
		expect(idleLine({ idleWarning: null, kicked: null }, true)).toBe('');
		const said = idleLine({ idleWarning: 30, kicked: null }, true);
		expect(said).toContain('30 seconds');
		expect(said).toMatch(/close the menu/i);
	});
	it('says the seat is gone, and how to come back', () => {
		expect(idleLine({ idleWarning: 30, kicked: 'idle' }, true)).toMatch(/close the menu/i);
		expect(idleLine({ idleWarning: 30, kicked: 'idle' }, true)).not.toContain('30');
	});
});

describe('the idle warning with the menu closed (#3216)', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('is on the screen over the game, and gone from there while the menu says it', () => {
		vi.useFakeTimers();
		const element = () => ({ id: '', className: '', textContent: '', setAttribute: vi.fn() });
		const settings = { open: false };
		const inMenu = element();
		const onScreen: ReturnType<typeof element>[] = [];
		const found: Record<string, unknown> = { '#settings': settings, '#idle-line': inMenu };
		vi.stubGlobal('document', {
			querySelector: (q: string) => found[q] ?? null,
			createElement: element,
			body: { append: (e: ReturnType<typeof element>) => onScreen.push(e) }
		});
		const mp: { idleWarning: number | null; kicked: 'idle' | null } = {
			idleWarning: null,
			kicked: null
		};
		worldMenu(mp as unknown as MpClient);
		const shown = () => {
			vi.advanceTimersByTime(500);
			return onScreen.map((e) => e.textContent).join('');
		};
		expect(shown()).toBe('');
		mp.idleWarning = 30;
		expect(shown()).toContain('30 seconds');
		expect(shown()).not.toMatch(/menu/i);
		settings.open = true;
		expect(shown()).toBe('');
		expect(inMenu.textContent).toMatch(/close the menu/i);
		settings.open = false;
		mp.kicked = 'idle';
		expect(shown()).toMatch(/given up/i);
		expect(shown()).not.toMatch(/menu/i);
		mp.idleWarning = null;
		mp.kicked = null;
		expect(shown()).toBe('');
	});
});
