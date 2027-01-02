import { describe, expect, it } from 'vitest';
import { controlRows } from '../../core/input/bindings';
import {
	armourHint,
	controlsHint,
	deadDriveHint,
	driveHint,
	footHint,
	takeoffHint
} from './controls';

describe('controlsHint', () => {
	it('keeps the desktop (#123, #3396) and pad lines', () => {
		expect(controlsHint('mouse', 'drag')).toBe(
			'A/D turn · W/S pitch · ←/→ roll · ↑/↓ throttle · Wheel zoom · Shift boost'
		);
		expect(controlsHint('gamepad', 'tilt')).toBe(
			'Left stick steer · LB/RB roll · LT/RT throttle · A boost'
		);
	});
	it('names the touch scheme in force (#76)', () => {
		expect(controlsHint('touch', 'drag')).toBe(
			'Drag · right thumb steers · left thumb rolls, throttles up/down'
		);
		expect(controlsHint('touch', 'tilt')).toBe('Tilt to steer · hold to boost · two fingers brake');
	});
	it('says when tilt was wanted but motion is off, and drag steers instead (#182)', () => {
		expect(controlsHint('touch', 'drag', true)).toBe(
			'Motion off: drag · right thumb steers · left thumb rolls, throttles up/down'
		);
		expect(controlsHint('mouse', 'drag', true)).toBe(controlsHint('mouse', 'drag'));
	});
	it('names the old fighter keys under ?fighterkeys=old (#908)', () => {
		expect(controlsHint('mouse', 'drag', false, false, false)).toBe(
			'←/→ turn · W/S pitch · A/D roll · ↑/↓ throttle · Wheel zoom · Shift boost'
		);
		expect(controlsHint('gamepad', 'drag', false, false, false)).toBe(
			controlsHint('gamepad', 'drag')
		);
	});
});

describe('controlsHint with Guardian mode (#218)', () => {
	it('adds the transform and its hold, Battloid (#219, #315), where they work', () => {
		expect(controlsHint('mouse', 'drag', false, true)).toBe(
			'A/D turn · W/S pitch · ←/→ roll · ↑/↓ throttle · Wheel zoom · Shift boost · X transform · hold X Battloid'
		);
		expect(controlsHint('gamepad', 'drag', false, true)).toMatch(
			/ · Y transform · hold Y Battloid$/
		);
		// Touch has its buttons on screen.
		expect(controlsHint('touch', 'drag', false, true)).toBe(controlsHint('touch', 'drag'));
	});
});

describe('the on-foot reminder (#222)', () => {
	it('names the run, the look and the way back in, for each device', () => {
		expect(footHint('mouse')).toBe(
			'WASD run · Mouse look · Space jump · C crouch · Shift sprint · F get in'
		);
		expect(footHint('gamepad')).toBe(
			'Left stick run · Right stick look · A sprint · X jump · B get in'
		);
		expect(footHint('touch')).toBe('Left thumb run · right thumb look');
		// In a stopped lift's car (#577): how to press a floor's button.
		expect(footHint('mouse', true)).toBe('Aim at a floor · Click or Q to go');
		expect(footHint('gamepad', true)).toBe('Right stick aim at a floor · RT go');
		expect(footHint('touch', true)).toBe('Look at a floor · tap to go');
	});

	it('beside the damaged Veritech with a kit, says to hold the Use key to repair (#754)', () => {
		expect(footHint('mouse', false, true)).toBe(
			'WASD run · Mouse look · Space jump · C crouch · Shift sprint · hold F repair'
		);
		expect(footHint('gamepad', false, true)).toBe(
			'Left stick run · Right stick look · A sprint · X jump · hold B repair'
		);
		expect(footHint('touch', false, true)).toBe('Left thumb run · right thumb look');
	});
});

describe('the on-foot hint with no Veritech (#2889)', () => {
	it('names the use key, and never a way back in', () => {
		const alone = (device: 'mouse' | 'gamepad' | 'touch') =>
			footHint(device, false, false, false, false);
		expect(alone('mouse')).toMatch(/ · F use$/);
		expect(alone('gamepad')).toMatch(/ · B use$/);
		expect(alone('touch')).toBe(footHint('touch'));
	});
});

describe('the on-foot hint with something in hand (#918)', () => {
	it('names the drop key, on keys and on a pad; touch has its button', () => {
		expect(footHint('mouse', false, false, true)).toMatch(/ · G drop$/);
		expect(footHint('gamepad', false, false, true)).toMatch(/ · Y drop$/);
		expect(footHint('mouse')).not.toMatch(/drop/);
		expect(footHint('touch', false, false, true)).toBe('Left thumb run · right thumb look');
	});
});

describe('takeoffHint (#769)', () => {
	it('names throttle up and boost for each device, from the binding table', () => {
		expect(takeoffHint('mouse')).toBe('Throttle up (↑) to roll · Shift boost to launch');
		expect(takeoffHint('gamepad')).toBe('RT throttle up to roll · A boost to launch');
		expect(takeoffHint('touch')).toBe('Throttle up to roll · boost to launch');
	});
});

describe('touch drag hints name the screen halves (#2392)', () => {
	const touch = (action: string, tilt = false) =>
		controlRows(tilt ? 'tilt' : 'drag', false, true).find((r) => r.action === action)?.touch;
	it('the hint says the left thumb throttles, not a second finger', () => {
		expect(controlsHint('touch', 'drag')).not.toMatch(/second finger/i);
		expect(controlsHint('touch', 'drag')).toMatch(/left thumb/i);
		expect(controlsHint('touch', 'drag', true)).toMatch(/left thumb/i);
	});
	it('the list puts roll, throttle and boost on the left thumb', () => {
		expect(touch('Roll')).toMatch(/left thumb/i);
		expect(touch('Throttle')).toMatch(/left thumb/i);
		expect(touch('Boost')).toMatch(/left thumb/i);
		expect(touch('Turn')).toMatch(/right thumb/i);
		expect(touch('Nose down / up')).toMatch(/right thumb/i);
	});
	it('the Guardian and Battloid rows name the halves, not the landing order', () => {
		expect(touch('Guardian / Battloid: strafe')).toMatch(/left thumb/i);
		expect(touch('Guardian / Battloid: turn')).toMatch(/right thumb/i);
	});
});

describe('tilt: slide to roll (#2845)', () => {
	const roll = (scheme: 'tilt' | 'drag', on: boolean) =>
		controlRows(scheme, false, true, true, false, false, true, true, on).find(
			(r) => r.action === 'Roll'
		)?.touch;

	it('the hint and the Roll row name the slide while it is on, for tilt only', () => {
		expect(controlsHint('touch', 'tilt', false, true, true, true)).toBe(
			'Tilt to steer · hold to boost · slide to roll · two fingers brake'
		);
		expect(roll('tilt', true)).toMatch(/slide/i);
		expect(roll('tilt', false)).toBe('—');
		expect(roll('drag', true)).toBe(roll('drag', false));
		expect(controlsHint('touch', 'drag', false, true, true, true)).toBe(
			controlsHint('touch', 'drag', false, true)
		);
	});
});

describe('the hint in armour (#2915)', () => {
	it('names the guns the jump (#3299) and the way back to a motorcycle', () => {
		expect(armourHint('mouse')).toBe(
			'WASD run · Mouse look · Click or Q gun · Right click or Z missiles · Space jump · Shift sprint · X ride'
		);
		expect(armourHint('gamepad')).toContain('RT gun · RB missiles · X jump');
		expect(armourHint('touch')).toBe('Left thumb run · right thumb look');
	});
});

describe('at the wheel (#3294)', () => {
	it('the hint names the button that drives, the brake and the steering, on each device', () => {
		expect(driveHint('mouse')).toBe(
			'Hold Shift accelerate · S brake, reverse · A/D steer · Mouse look · F get out'
		);
		expect(driveHint('gamepad')).toBe(
			'Hold A accelerate · Left stick back brake, reverse · sideways steer · Right stick look · B get out'
		);
		expect(driveHint('touch')).toBe(
			'Hold Accelerate · left thumb steers, down brakes · Get out button'
		);
		expect(driveHint('mouse', false)).toMatch(/^W accelerate · Shift floor it/);
	});

	const row = (gasButton?: boolean) =>
		controlRows('drag', false, true, true, false, false, true, true, false, false, gasButton).find(
			(r) => r.action === 'In a car: drive'
		);

	it('the controls list says it from the binding table, and the old way with the switch', () => {
		expect(row()?.keys).toBe('Hold Shift accelerate · S brake, reverse · A D steer');
		expect(row()?.pad).toBe('Hold A accelerate · Left stick back brake, reverse, sideways steer');
		expect(row()?.touch).toBe('Hold the Accelerate button · left thumb down brake, sideways steer');
		expect(row(false)?.keys).toBe('W throttle · S brake, reverse · A D steer');
		expect(row(false)?.touch).toMatch(/up throttle/);
	});
});

describe('controlsHint on legs (#4002)', () => {
	it('names strafe, turn and walk in Guardian and Battloid, not roll or throttle', () => {
		for (const form of ['guardian', 'battloid']) {
			for (const device of ['mouse', 'gamepad', 'touch'] as const) {
				const line = controlsHint(device, 'drag', false, true, true, false, form);
				expect(line).toMatch(/strafe/);
				expect(line).not.toMatch(/roll|throttle/);
			}
		}
	});
	it('keeps the fighter line for the fighter', () => {
		expect(controlsHint('mouse', 'drag', false, true, true, false, 'fighter')).toMatch(/roll/);
	});
});

describe('deadDriveHint (#4575)', () => {
	it('names the brake and steering on every device, with no accelerate or reverse', () => {
		expect(deadDriveHint('mouse')).toBe('S brake · A/D steer · Mouse look');
		expect(deadDriveHint('gamepad')).toBe(
			'Left stick back brake · sideways steer · Right stick look'
		);
		expect(deadDriveHint('touch')).toBe('Left thumb steers, down brakes · right thumb look');
	});
});
