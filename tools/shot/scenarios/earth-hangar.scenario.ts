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
/** ...on the wave whose light it is (#4264), its Invid undrawn. */
const light = (state: string, wave: number, about: string, more: Partial<Scenario> = {}) =>
	at(state, about, {
		query: `${EARTH}&alphahives=on&at=chase&wave=${wave}&shotinvid=off&shothangar=${state}`,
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
	}),
	'earth-alpha-apron': at('apron', 'In the Alpha, out before its doorway, waiting (#4473)', {
		hud: true
	}),
	'earth-alpha-start': at(
		'ready',
		'Got into at the jet, rolled out by itself, the throttle opened: lifting (#4473)',
		{
			hud: true,
			steps: [
				{ frame: 4, down: ['KeyF'] },
				{ frame: 6, up: ['KeyF'] },
				{ frame: 125, down: ['ArrowUp'] }
			],
			frame: 155
		}
	),
	'earth-alpha-home': at('flown', 'Coming home, low over the ruins: Land offered (#4473)', {
		hud: true,
		steps: [{ frame: 2, down: ['ArrowDown'] }],
		frame: 30
	}),
	'earth-alpha-over': at('over', 'Over the town in the afternoon (#4473)', {
		hud: true,
		frame: 36
	}),
	'earth-alpha-over-gold': light('over', 4, '...in gold light', { hud: true, frame: 36 }),
	'earth-alpha-over-sunset': light('over', 7, '...at sunset', { hud: true, frame: 36 }),
	'earth-alpha-high': at('high', 'As high as the climb goes, the whole town under it (#4473)', {
		hud: true,
		frame: 36
	}),
	'earth-alpha-far': at('far', 'Too far out: told to return (#4473)', { hud: true, frame: 36 }),
	'earth-alpha-high-phone': at('high', '...on a phone', { device: 'phone', hud: true, frame: 36 }),
	'earth-pile-door': at(
		'pile',
		'In its doorway: the canisters brought home, stacked on the bench (#4368)',
		{ camera: 'pilot,0,~18,2' }
	),
	'earth-pile-bench': at('bench', 'At the bench, seven canisters stored: Take canister (#4368)', {
		hud: true
	}),
	'earth-alpha-guns': at(
		'guns',
		'At the Alpha’s guns, enough stored for the first level: Get in, Upgrade guns (#4368)',
		{ hud: true }
	),
	'earth-alpha-missiles': at('missiles', 'At its missiles, the same (#4368)', { hud: true }),
	'earth-alpha-shields': at('shields', 'At its shields, the same (#4368)', { hud: true }),
	'earth-alpha-poor': at('poor', 'At its guns with two canisters stored: what it needs (#4368)', {
		hud: true
	}),
	'earth-alpha-poor-phone': at('poor', '...and on a phone (#4368)', { hud: true, device: 'phone' }),
	'earth-alpha-plain': at(
		'ready',
		'The Alpha with nothing bought for it, to set beside the next two (#4368)',
		{ camera: JET }
	),
	'earth-alpha-half': at('half', 'The first level of its guns, missiles and shields (#4368)', {
		camera: JET
	}),
	'earth-alpha-full': at('full', 'The big level of all three, and a big pile (#4368)', {
		camera: JET
	}),
	'earth-alpha-fullflown': at('fullflown', 'The big level of all three, in the air (#4368)', {
		hud: true,
		frame: 60,
		camera: 'craft,16,~150,-12'
	}),
	'earth-alpha-guns-phone': at(
		'guns',
		'At its guns on a phone, enough stored: Get in, Upgrade guns (#4368)',
		{ hud: true, device: 'phone' }
	),
	'earth-raid-warn': at(
		'raidwarn',
		'Hangar under attack: shut doors, three Invid pounding outside, warning banner and flashing radar (#4369)',
		{ query: `${EARTH}&alphahives=on&shothangar=raidwarn`, hud: true, frame: 10 }
	),
	'earth-raid-breach': at(
		'raidbreach',
		'Hangar breached: smashed doors knocked off the rail and a thief escaping with a glowing canister (#4369)',
		{ query: `${EARTH}&alphahives=on&shothangar=raidbreach`, hud: true, frame: 10 }
	),
	'earth-raid-thief': at(
		'raidthief',
		'Invid thief running off down the street clutching a stolen protoculture canister in plain sight (#4369)',
		{ query: `${EARTH}&alphahives=on&shothangar=raidthief`, frame: 10 }
	)
} satisfies Record<string, Scenario>;
