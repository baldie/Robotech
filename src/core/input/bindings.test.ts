import { describe, expect, it } from 'vitest';
import {
	controlRows,
	FLIGHT_KEYS,
	KEYS,
	keyName,
	keyOf,
	PAD,
	padOf,
	pickUseKey,
	setUseKeyScheme
} from './bindings';

describe('the binding table (#99)', () => {
	it('names keys the way a player reads them', () => {
		expect(keyName('KeyW')).toBe('W');
		expect(keyName('ArrowUp')).toBe('↑');
		expect(keyName('ShiftRight')).toBe('Shift');
		expect(keyName('Escape')).toBe('Esc');
		expect(keyName('Space')).toBe('Space');
		expect(keyOf('pitchForward')).toBe('W');
		expect(padOf('rollLeft')).toBe('LB');
		expect(padOf('menu')).toBe('Start');
	});
	it('flies on the flight keys only: Esc, Space and Enter stay the page’s', () => {
		for (const code of ['KeyW', 'KeyS', 'ArrowLeft', 'KeyA', 'ArrowUp', 'ArrowDown', 'ShiftLeft'])
			expect(FLIGHT_KEYS.has(code)).toBe(true);
		for (const code of ['Escape', 'Space', 'Enter', 'Tab'])
			expect(FLIGHT_KEYS.has(code)).toBe(false);
	});
	it('gives no key two flight jobs', () => {
		const flight = [...FLIGHT_KEYS];
		const uses = flight.map(
			(code) =>
				Object.entries(KEYS).filter(
					([action, codes]) =>
						!['menu', 'replay', 'launch'].includes(action) &&
						(codes as readonly string[]).includes(code)
				).length
		);
		expect(uses.every((n) => n === 1)).toBe(true);
	});
	it('closes the menu with the button that opens it', () => {
		expect(PAD.back).toContain(PAD.menu[0]);
	});
});

describe('controlRows (#128)', () => {
	it('lists every device for each action, from the table', () => {
		const rows = controlRows('drag', false);
		expect(rows.map((r) => r.action)).toEqual([
			'Turn',
			'Nose down / up',
			'Roll',
			'Throttle',
			'Camera zoom / first person',
			'Boost',
			'Swarm Missiles / Heavy Rocket',
			'Menu'
		]);
		const pitch = rows[1]!;
		expect(pitch.keys).toBe('W / S');
		expect(rows[3]).toMatchObject({ keys: '↑ / ↓', pad: 'LT / RT' });
		expect(rows[4]).toMatchObject({ keys: 'Mouse wheel' });
		// The fighter (#908): A/D turn, the arrows roll.
		expect(rows[0]).toMatchObject({ keys: 'A / D', pad: 'Left stick' });
		expect(rows[2]).toMatchObject({ keys: '← / →', pad: 'LB / RB' });
		expect(rows[6]).toMatchObject({
			keys: 'Right click · Z',
			pad: 'X',
			touch: 'Swarm Missiles button'
		});
		expect(rows[7]).toMatchObject({ keys: 'Esc', pad: 'Start', touch: 'Menu button' });
		for (const row of rows) for (const cell of Object.values(row)) expect(cell).not.toBe('');
	});
	it('names the old fighter keys under ?fighterkeys=old (#908)', () => {
		const rows = controlRows('drag', false, false, false, false, false, false);
		expect(rows[0]!.keys).toBe('← / →');
		expect(rows[2]!.keys).toBe('A / D');
	});
	it("keeps Guardian's strafe on A/D and its turn on the arrows (#657, #908)", () => {
		const rows = controlRows('drag', false, true);
		expect(rows.find((r) => r.action === 'Guardian / Battloid: strafe')!.keys).toBe('A / D');
		expect(rows.find((r) => r.action === 'Guardian / Battloid: turn')!.keys).toMatch(/^← →/);
	});
	it('says how the hand blaster fires only where the pilot has one (#2896)', () => {
		const rows = (blaster: boolean) =>
			controlRows('drag', false, true, true, false, false, true, false, false, blaster).filter(
				(r) => r.action === 'On foot: hand blaster'
			);
		expect(rows(true)).toEqual([
			{ action: 'On foot: hand blaster', keys: 'Click · Z', pad: 'RB', touch: 'Fire button' }
		]);
		expect(rows(false)).toEqual([]);
	});
	it('puts the radar on the right button everywhere, and off the left one on Earth (#3376)', () => {
		const radar = (blaster: boolean) =>
			controlRows('drag', false, true, true, false, false, true, false, false, blaster).find((r) =>
				r.action.startsWith('On foot: radar')
			)!.keys;
		expect(radar(false)).toBe('Hold click or right click · Q');
		expect(radar(true)).toBe('Hold right click · Q');
	});
	it('follows the invert toggle and the touch scheme', () => {
		expect(controlRows('drag', true)[1]!.keys).toBe('S / W');
		expect(controlRows('drag', false)[1]!.pad).toBe('Left stick forward / back');
		expect(controlRows('drag', true)[1]!.pad).toBe('Left stick back / forward');
		expect(controlRows('tilt', false)[0]!.touch).toBe('Tilt left / right');
		expect(controlRows('drag', false)[0]!.touch).toBe('Right thumb left / right');
	});
});

describe('the transform (#218)', () => {
	it('is X on the keyboard (E no longer, #920) and Y on the pad, outside the always-on flight keys', () => {
		expect(KEYS.transform).toEqual(['KeyX']);
		expect(PAD.transform).toEqual([3]);
		// Taken only with Guardian on (render/devices/flightInput).
		expect(FLIGHT_KEYS.has('KeyE')).toBe(false);
		expect(FLIGHT_KEYS.has('KeyX')).toBe(false);
	});
	it('gets a row in the controls list only where it works', () => {
		expect(controlRows('drag', false).map((r) => r.action)).not.toContain('Transform');
		const rows = controlRows('tilt', false, true);
		expect(rows.find((r) => r.action === 'Transform')).toEqual({
			action: 'Transform',
			keys: 'X',
			pad: 'Y',
			touch: 'Transform button'
		});
	});
});

describe('the hold (#315)', () => {
	it('has no key or button of its own: the pad’s X is the missiles’ (#221), and Q is the gun’s (#220)', () => {
		expect('stand' in KEYS).toBe(false);
		expect('stand' in PAD).toBe(false);
		for (const [action, codes] of Object.entries(KEYS))
			if (action !== 'fire') expect(codes).not.toContain('KeyQ');
		// The jump (#416) shares X: it is taken only on foot, where there are no missiles.
		for (const [action, buttons] of Object.entries(PAD))
			if (action !== 'missile' && action !== 'jump') expect(buttons).not.toContain(2);
		expect(FLIGHT_KEYS.has('KeyQ')).toBe(false);
	});
	it('gets a row in the controls list wherever Guardian is', () => {
		expect(controlRows('drag', false).map((r) => r.action)).not.toContain('Battloid');
		expect(controlRows('drag', false, true).find((r) => r.action === 'Battloid')).toEqual({
			action: 'Battloid',
			keys: 'Hold X',
			pad: 'Hold Y',
			touch: 'Hold the Transform button'
		});
	});
});

describe('the gun pod’s trigger (#220)', () => {
	it('is Q, the mouse’s left button and the right trigger, and nothing else’s', () => {
		expect(KEYS.fire).toEqual(['KeyQ']);
		expect(PAD.fire).toEqual([7]);
		// In Fighter (#547) the right trigger is the throttle: B, free there, fires.
		expect(PAD.fighterFire).toEqual([1]);
		expect(PAD.exit).toEqual([1]);
		for (const [action, codes] of Object.entries(KEYS))
			if (action !== 'fire') expect(codes).not.toContain('KeyQ');
		// Q is not a flight key: the device layer takes it only where Guardian is.
		expect(FLIGHT_KEYS.has('KeyQ')).toBe(false);
	});
	it('gets a row in the controls list wherever Guardian is', () => {
		expect(controlRows('drag', false).map((r) => r.action)).not.toContain('Fire');
		expect(controlRows('drag', false, true).find((r) => r.action === 'Fire')).toEqual({
			action: 'Fire',
			keys: 'Click · Q',
			pad: 'RT · B in Fighter',
			touch: 'Hold the Fire button'
		});
	});
});

describe('the missiles (#221)', () => {
	it('are Z (X went to the transform, #729), and the pad’s X, clashing with no other key or button', () => {
		expect(KEYS.missile).toEqual(['KeyZ']);
		expect(PAD.missile).toEqual([2]);
		for (const [action, codes] of Object.entries(KEYS))
			if (action !== 'missile') expect(codes).not.toContain('KeyZ');
		expect(KEYS.missile).not.toContain('KeyX');
		// The jump (#416) shares X: it is taken only on foot, where there are no missiles.
		for (const [action, buttons] of Object.entries(PAD))
			if (action !== 'missile' && action !== 'jump') expect(buttons).not.toContain(2);
	});
});

describe('jump and crouch on foot (#416)', () => {
	it('are Space and C held, the pad’s X and LB held, listed with On foot', () => {
		expect(KEYS.jump).toEqual(['Space']);
		expect(KEYS.crouch).toEqual(['KeyC']);
		expect(FLIGHT_KEYS.has('Space')).toBe(false);
		expect(FLIGHT_KEYS.has('KeyC')).toBe(false);
		for (const [action, codes] of Object.entries(KEYS))
			if (action !== 'crouch') expect(codes).not.toContain('KeyC');
		const row = controlRows('drag', false, true, true).find(
			(r) => r.action === 'On foot: jump / crouch'
		);
		expect(row).toMatchObject({
			keys: 'Space / hold C',
			pad: 'X / hold LB',
			touch: 'Jump button / hold the Crouch button'
		});
		expect(controlRows('drag', false, true, false).map((r) => r.action)).not.toContain(
			'On foot: jump / crouch'
		);
	});
});

describe('on foot in the controls list (#222)', () => {
	it('lists getting out only with On foot on, where Guardian is', () => {
		const actions = (guardian: boolean, foot: boolean) =>
			controlRows('drag', false, guardian, foot).map((r) => r.action);
		expect(actions(true, false)).not.toContain('Get out / in');
		expect(actions(false, true)).not.toContain('Get out / in');
		expect(controlRows('drag', false, true, true).find((r) => r.action === 'Get out / in')).toEqual(
			{
				action: 'Get out / in',
				keys: 'F',
				pad: 'B',
				touch: 'Tap the prompt in the centre'
			}
		);
	});
});

describe('the lift in the controls list (#3223)', () => {
	it('names the aim and the press that ride it (#577), not the old panel’s digits and D-pad', () => {
		expect(
			controlRows('drag', false, true, true).find((r) => r.action === 'On foot: lift')
		).toEqual({
			action: 'On foot: lift',
			keys: 'Aim at a floor button · Click or Q',
			pad: 'Aim at a floor button · RT',
			touch: 'Look at a floor button, then tap'
		});
	});
});

describe('repair in the controls list (#754, card #752)', () => {
	it('names the hold of the Use key, with Repair and on foot on', () => {
		const row = controlRows('drag', false, true, true, true).find(
			(r) => r.action === 'On foot: repair the jet fighter'
		);
		expect(row).toEqual({
			action: 'On foot: repair the jet fighter',
			keys: 'Hold F beside it with a repair kit',
			pad: 'Hold B beside it with a repair kit',
			touch: 'Hold the prompt in the centre'
		});
		// The Use key is F (#920); the throttle moved to the arrows.
		expect(KEYS.exit).toEqual(['KeyF']);
		expect(KEYS.throttleDown).toEqual(['ArrowDown']);
		const actions = (foot: boolean, repair: boolean) =>
			controlRows('drag', false, true, foot, repair).map((r) => r.action);
		expect(actions(true, false)).not.toContain('On foot: repair the jet fighter');
		expect(actions(false, true)).not.toContain('On foot: repair the jet fighter');
	});
});

describe('the hand in the controls list (#918)', () => {
	it('names pick up and drop on every device, only with the hand on', () => {
		const row = (hand: boolean) =>
			controlRows('drag', false, true, true, false, hand).find((r) =>
				r.action.startsWith('On foot: pick up / drop')
			);
		expect(row(false)).toBeUndefined();
		expect(row(true)).toEqual({
			action: 'On foot: pick up / drop (one item in hand)',
			keys: 'F / G',
			pad: 'B / Y',
			touch: 'Tap the prompt in the centre / Drop button'
		});
	});

	it('drops on a key nothing else on foot uses', () => {
		const onFoot = [
			'exit',
			'jump',
			'crouch',
			'fire',
			'pitchForward',
			'pitchBack',
			'rollLeft',
			'rollRight',
			'boost',
			'transform',
			'missile',
			'menu'
		] as const;
		for (const action of onFoot)
			for (const code of KEYS[action]) expect(KEYS.drop).not.toContain(code);
	});

	it('G drops (#924), never F; under `?usekey=old`, where G uses, V drops', () => {
		expect(KEYS.drop).toEqual(['KeyG']);
		expect(KEYS.drop).not.toContain('KeyF');
		try {
			setUseKeyScheme('old');
			expect(KEYS.exit).toEqual(['KeyG']);
			expect(KEYS.drop).toEqual(['KeyV']);
			const row = controlRows('drag', false, true, true, false, true).find((r) =>
				r.action.startsWith('On foot: pick up / drop')
			);
			expect(row).toMatchObject({ keys: 'G / V', touch: 'Pick up button / Drop button' });
		} finally {
			setUseKeyScheme('new');
		}
		expect(KEYS.drop).toEqual(['KeyG']);
	});
});

describe('the Use key is F (#920)', () => {
	it('F uses, G only drops (#924), and F is no other key’s', () => {
		expect(KEYS.exit).toEqual(['KeyF']);
		for (const [action, codes] of Object.entries(KEYS)) {
			// The retry after MIA is the Use key too (#3683).
			if (action !== 'exit' && action !== 'replay') expect(codes).not.toContain('KeyF');
			if (action !== 'drop') expect(codes).not.toContain('KeyG');
		}
		// Taken only where Guardian and On foot are (the device layer), like before.
		expect(FLIGHT_KEYS.has('KeyF')).toBe(false);
	});
	it('↑/↓ throttle and pitch no longer; R throttles no longer (it flies again after a run)', () => {
		expect(KEYS.throttleUp).toEqual(['ArrowUp']);
		expect(KEYS.throttleDown).toEqual(['ArrowDown']);
		expect(KEYS.pitchForward).toEqual(['KeyW']);
		expect(KEYS.pitchBack).toEqual(['KeyS']);
		expect(FLIGHT_KEYS.has('KeyR')).toBe(false);
		expect(KEYS.replay).toEqual(['KeyF']);
	});
	it('the retry follows the Use key under either scheme (#3683)', () => {
		expect(KEYS.replay).toEqual(KEYS.exit);
		setUseKeyScheme('old');
		try {
			expect(KEYS.replay).toEqual(KEYS.exit);
			expect(KEYS.replay).toEqual(['KeyG']);
		} finally {
			setUseKeyScheme('new');
		}
	});
	it('`?usekey=old` is the kill switch, read from the link', () => {
		expect(pickUseKey('')).toBe('new');
		expect(pickUseKey('?usekey=old')).toBe('old');
		expect(pickUseKey('?usekey=OLD')).toBe('old');
		expect(pickUseKey('?usekey=x')).toBe('new');
	});
	it('the kill switch puts back G, R/F, the arrows pitching and E, then new puts F back', () => {
		try {
			setUseKeyScheme('old');
			expect(KEYS.exit).toEqual(['KeyG']);
			expect(KEYS.throttleDown).toEqual(['KeyF']);
			expect(KEYS.transform).toEqual(['KeyE', 'KeyX']);
			expect(FLIGHT_KEYS.has('KeyF')).toBe(true);
			expect(FLIGHT_KEYS.has('ArrowUp')).toBe(true);
			const rows = controlRows('drag', false, true, true);
			expect(rows[1]!.keys).toBe('W / S · ↑ ↓');
			expect(rows.find((r) => r.action === 'Throttle')!.keys).toBe('R / F');
			expect(rows.find((r) => r.action === 'Get out / in')).toMatchObject({
				keys: 'G',
				touch: 'Get out button'
			});
		} finally {
			setUseKeyScheme('new');
		}
		expect(KEYS.exit).toEqual(['KeyF']);
		expect(FLIGHT_KEYS.has('KeyF')).toBe(false);
		expect(FLIGHT_KEYS.has('ArrowUp')).toBe(true);
		expect(FLIGHT_KEYS.has('KeyR')).toBe(false);
	});
});
