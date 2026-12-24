import { describe, expect, it } from 'vitest';
import { idleLine, WORLD_MENU_TITLE } from './worldMenu';

describe('the menu in a shared world (#3029)', () => {
	it('never says the game is paused', () => {
		expect(WORLD_MENU_TITLE).not.toBe('');
		expect(WORLD_MENU_TITLE).not.toMatch(/pause/i);
	});
	it('says nothing of idling until the room warns, then the time left and how to stay', () => {
		expect(idleLine({ idleWarning: null, kicked: null })).toBe('');
		const said = idleLine({ idleWarning: 30, kicked: null });
		expect(said).toContain('30 seconds');
		expect(said).toMatch(/close the menu/i);
	});
	it('says the seat is gone, and how to come back', () => {
		expect(idleLine({ idleWarning: 30, kicked: 'idle' })).toMatch(/close the menu/i);
		expect(idleLine({ idleWarning: 30, kicked: 'idle' })).not.toContain('30');
	});
});
