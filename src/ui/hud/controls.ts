import { fighterKeyLabels, keyOf, padOf } from '../../core/input/bindings';
import type { InputDevice } from '../../core/input/intent';
import type { TouchScheme } from '../../core/input/touch';

/**
 * The reminder on foot (#222): run, look, sprint, and the way back in. In a
 * stopped lift's car (#577), how to press a floor's button on its wall.
 * Beside the damaged Veritech with a repair kit (`repair`, #754) the same key
 * repairs, held, rather than getting in: the hint says so. With something in
 * hand (`holding`, #918) it names the drop key; touch has its Drop button.
 * With no Veritech to get back into (`machine` false, #2889) the key just uses things.
 */
export function footHint(
	device: InputDevice,
	lift = false,
	repair = false,
	holding = false,
	machine = true,
	/** The pilot has the hand blaster (#2896): the hint names its press; touch has its Fire button. */
	blaster = false
): string {
	const use = machine ? 'get in' : 'use';
	if (lift) {
		if (device === 'gamepad') return `Right stick aim at a floor · ${padOf('fire')} go`;
		if (device === 'touch') return 'Look at a floor · tap to go';
		return `Aim at a floor · Click or ${keyOf('fire')} to go`;
	}
	if (device === 'gamepad')
		return `Left stick run · Right stick look · ${padOf('boost')} sprint · ${padOf('jump')} jump${blaster ? ` · ${padOf('shoot')} shoot` : ''} · ${repair ? `hold ${padOf('exit')} repair` : `${padOf('exit')} ${use}`}${holding ? ` · ${padOf('drop')} drop` : ''}`;
	if (device === 'touch') return 'Left thumb run · right thumb look';
	return `${keyOf('pitchForward')}${keyOf('rollLeft')}${keyOf('pitchBack')}${keyOf('rollRight')} run · Mouse look${blaster ? ` · Click or ${keyOf('missile')} shoot · Right click radar` : ''} · ${keyOf('jump')} jump · ${keyOf('crouch')} crouch · ${keyOf('boost')} sprint · ${repair ? `hold ${keyOf('exit')} repair` : `${keyOf('exit')} ${use}`}${holding ? ` · ${keyOf('drop')} drop` : ''}`;
}

/** At the wheel (#3294): what drives it. `gasButton` false (`?gasbutton=off`): the stick does, and the sprint floors it. */
export function driveHint(device: InputDevice, gasButton = true, bike = false): string {
	const out = bike ? 'get off' : 'get out';
	const outButton = bike ? 'Get off button' : 'Get out button';
	if (device === 'gamepad')
		return `${gasButton ? `Hold ${padOf('boost')} accelerate · Left stick back` : `Left stick accelerate · ${padOf('boost')} floor it · back`} brake, reverse · sideways steer · Right stick look · ${padOf('exit')} ${out}`;
	if (device === 'touch')
		return gasButton
			? 'Hold Accelerate · left thumb steers, down brakes · ' + outButton
			: 'Left thumb up drives, down brakes, sideways steers · ' + outButton;
	const go = gasButton
		? `Hold ${keyOf('boost')} accelerate`
		: `${keyOf('pitchForward')} accelerate · ${keyOf('boost')} floor it`;
	return `${go} · ${keyOf('pitchBack')} brake, reverse · ${keyOf('rollLeft')}/${keyOf('rollRight')} steer · Mouse look · ${keyOf('exit')} ${out}`;
}

/**
 * At the wheel of a dead car still rolling too fast to get out (#4575): no
 * engine, no reverse, only the brake and the wheel to bring it to a stop.
 */
export function deadDriveHint(device: InputDevice): string {
	if (device === 'gamepad') return 'Left stick back brake · sideways steer · Right stick look';
	if (device === 'touch') return 'Left thumb steers, down brakes · right thumb look';
	return `${keyOf('pitchBack')} brake · ${keyOf('rollLeft')}/${keyOf('rollRight')} steer · Mouse look`;
}

/** Seated in the passenger's seat (#3342): the car does not start, so only the look and the way out. */
export function passengerHint(device: InputDevice, bike = false): string {
	const out = bike ? 'get off' : 'get out';
	if (device === 'gamepad') return `Right stick look · ${padOf('exit')} ${out}`;
	if (device === 'touch') return `Right thumb look · ${bike ? 'Get off' : 'Get out'} button`;
	return `Mouse look · ${keyOf('exit')} ${out}`;
}

/** The Cyclone in armour (#2915): what it walks and fights with, and the way back to a motorcycle. */
export function armourHint(device: InputDevice): string {
	if (device === 'gamepad')
		return `Left stick run · Right stick look · ${padOf('fire')} gun · ${padOf('armourMissile')} missiles · ${padOf('jump')} jump · ${padOf('boost')} sprint · ${padOf('transform')} ride`;
	if (device === 'touch') return 'Left thumb run · right thumb look';
	return `${keyOf('pitchForward')}${keyOf('rollLeft')}${keyOf('pitchBack')}${keyOf('rollRight')} run · Mouse look · Click or ${keyOf('fire')} gun · Right click or ${keyOf('missile')} missiles · ${keyOf('jump')} jump · ${keyOf('boost')} sprint · ${keyOf('transform')} ride`;
}

/**
 * The one-line controls reminder under the instruments, for the device in use.
 * Keys and buttons come from the binding table (#99); the full list is in the
 * settings menu.
 */
export function controlsHint(
	device: InputDevice,
	scheme: TouchScheme,
	/** Tilt was wanted but motion is refused or missing (#182). */
	tiltUnavailable = false,
	/** Guardian is there (#218): name the transform and its hold (Battloid, #219, #315). Touch has its buttons. */
	guardian = false,
	/** The fighter's arrows roll and A/D turn (#908); false under `?fighterkeys=old`. */
	fighterKeys = true,
	/** Steering by tilt, a finger's slide rolls (#2845). */
	slideRoll = false,
	/** The Veritech's form: on legs (Guardian, Battloid) A/D strafe, ←/→ turn and W/S walk (#4002). */
	form?: string
): string {
	const legs = form === 'guardian' || form === 'battloid';
	const stand = (key: string) => (guardian ? ` · hold ${key} Battloid` : '');
	if (legs && device === 'gamepad')
		return `Left stick strafe, walk · Right stick or ${padOf('rollLeft')}/${padOf('rollRight')} turn · ${padOf('boost')} boost · ${padOf('transform')} transform${form === 'guardian' ? ` · hold ${padOf('transform')} Battloid` : ''}`;
	if (legs && device === 'touch' && scheme !== 'tilt')
		return 'Left thumb strafes, walks · right thumb turns';
	if (legs && device === 'mouse')
		return `${keyOf('rollLeft')}/${keyOf('rollRight')} strafe · ${keyOf('yawLeft')}/${keyOf('yawRight')} turn · ${keyOf('pitchForward')}/${keyOf('pitchBack')} walk · ${keyOf('boost')} boost · ${keyOf('transform')} transform${form === 'guardian' ? ` · hold ${keyOf('transform')} Battloid` : ''}`;
	if (device === 'gamepad')
		return `Left stick steer · ${padOf('rollLeft')}/${padOf('rollRight')} roll · ${padOf('throttleDown')}/${padOf('throttleUp')} throttle · ${padOf('boost')} boost${guardian ? ` · ${padOf('transform')} transform` : ''}${stand(padOf('transform'))}`;
	if (device === 'touch')
		return scheme === 'tilt'
			? `Tilt to steer · hold to boost · ${slideRoll ? 'slide to roll · ' : ''}two fingers brake`
			: `${tiltUnavailable ? 'Motion off: drag' : 'Drag'} · right thumb steers · left thumb rolls, throttles up/down`;
	const fighter = fighterKeyLabels(fighterKeys);
	const throttle = `${keyOf('throttleUp')}/${keyOf('throttleDown')}`;
	return `${fighter.turn} turn · ${keyOf('pitchForward')}/${keyOf('pitchBack')} pitch · ${fighter.roll} roll · ${throttle} throttle · Wheel zoom · ${keyOf('boost')} boost${guardian ? ` · ${keyOf('transform')} transform` : ''}${stand(keyOf('transform'))}`;
}

/**
 * The line for a pilot in the spare Veritech waiting on its brakes (#769,
 * #674): throttle up to roll, boost to launch. Keys and buttons come from the
 * binding table (#99); touch has no binding to name.
 */
export function takeoffHint(device: InputDevice): string {
	if (device === 'gamepad')
		return `${padOf('throttleUp')} throttle up to roll · ${padOf('boost')} boost to launch`;
	if (device === 'touch') return 'Throttle up to roll · boost to launch';
	return `Throttle up (${keyOf('throttleUp')}) to roll · ${keyOf('boost')} boost to launch`;
}
