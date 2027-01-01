import { expect, it } from 'vitest';
import { dodges, lineLook } from './missionLine';

it('says the words the ticket settled, and only the breach flashes (#3829)', () => {
	expect(lineLook({ id: 'chase', ms: 0 }, 'mouse')).toEqual({
		text: 'Chase the intruder',
		how: null,
		flash: false
	});
	expect(lineLook({ id: 'breach', ms: 0 }, 'mouse')).toEqual({
		text: 'Star Defense Fortress breached. Fly in!',
		how: null,
		flash: true
	});
	expect(lineLook(null, 'mouse')).toBeNull();
});

it('steps down out of the way of what is chased, and back only once that is well clear', () => {
	const place = { left: 100, top: 50, right: 300, bottom: 90 };
	const mark = (left: number, top: number) => ({ left, top, right: left + 38, bottom: top + 38 });
	expect(dodges(place, mark(200, 60), false)).toBe(true);
	expect(dodges(place, mark(200, 200), false)).toBe(false);
	expect(dodges(place, mark(500, 60), false)).toBe(false);
	expect(dodges(place, null, true)).toBe(false);
	// Just clear of it: it stays where it is, up or down.
	expect(dodges(place, mark(200, 100), true)).toBe(true);
	expect(dodges(place, mark(200, 100), false)).toBe(false);
});

it('says how the Cyclone is refuelled, with the control of whatever is in hand (#4330)', () => {
	const how = (device: 'mouse' | 'gamepad' | 'touch') =>
		lineLook({ id: 'refuel', ms: 0 }, device)!.how;
	expect(how('mouse')).toBe('Stand beside it and hold F to pour in a canister');
	expect(how('gamepad')).toContain('hold B to');
	expect(how('touch')).toContain('Fill tank');
});
