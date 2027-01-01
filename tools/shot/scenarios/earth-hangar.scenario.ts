import { EARTH, type Scenario } from './common.ts';

export const order = 1610;

/** The hangar with the Alpha Fighter in it (#4362), the pilot stood there by `?shothangar=`. */
const at = (state: string, about: string, more: Partial<Scenario> = {}): Scenario => ({
	about: `${about} (#4362)`,
	query: `${EARTH}&scout=off&alphahives=on&shothangar=${state}`,
	frameMs: 50,
	frame: 40,
	...more
});
/** Past the pilot at the jet, from by the doorway and a little to one side. */
const JET = 'pilot,5.5,~-32,-14';
const HOLDING = [{ frame: 6, down: ['KeyF'] }];

export default {
	'earth-hangar-street': at('street', 'The hangar from the street before it', { hud: true }),
	'earth-hangar-side': at(
		'street',
		'The hangar from down the street: its chequer and its windsock',
		{
			camera: '119.5:7:190,48,24,-3'
		}
	),
	'earth-hangar-door': at(
		'door',
		'In its doorway: a shape under a cloth, and a bigger one behind',
		{
			camera: 'pilot,0,~0,2'
		}
	),
	'earth-hangar-cloth': at('cloth', 'At the shape under the cloth, its prompt up', { hud: true }),
	'earth-hangar-reveal': at('cloth', 'The cloth half way off the Alpha', {
		steps: HOLDING,
		frame: 46,
		camera: JET
	}),
	'earth-hangar-bare': at('bare', 'The Alpha uncovered: dark, a wing down, its panels open', {
		camera: JET
	}),
	'earth-hangar-mend1': at('mend1', 'The first stage paid for: its engines glow', { camera: JET }),
	'earth-hangar-mend2': at('mend2', 'The second: its wing is straight', { camera: JET }),
	'earth-hangar-ready': at('ready', 'The third: its panels shut, its engines lit, ready', {
		camera: JET
	}),
	'earth-hangar-pay': at('bare', 'Paying for the first stage, the price in the prompt', {
		steps: HOLDING,
		frame: 30,
		hud: true
	}),
	'earth-hangar-short': at(
		'short',
		'At the Alpha with no scrap, the Cyclone beside and a canister for it: Get on, Fill tank (#4437)',
		{ hud: true }
	),
	'earth-hangar-lying': at(
		'lying',
		'At the shape under the cloth, a repair kit at the pilot’s feet and the Cyclone beside: Pick up, Pull the cloth (#4468)',
		{ hud: true }
	),
	'earth-hangar-beta': at('beta', 'The much bigger shape behind it, under its own cloth', {
		camera: '119.5:4:214,13.5,30,4'
	}),
	'earth-hangar-phone': at('cloth', 'The shape under the cloth on a phone', {
		device: 'phone',
		hud: true
	})
} satisfies Record<string, Scenario>;
