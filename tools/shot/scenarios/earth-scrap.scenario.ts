import { EARTH, type Scenario } from './common.ts';

export const order = 1587;

/** One part of a kind (#3438), its shine half way over it: `?shotscrap=` stands the pilot before it. */
const at = (
	kind: string,
	about: string,
	camera: string,
	more: Partial<Scenario> = {}
): Scenario => ({
	about: `${about} (#3438), shining`,
	query: `${EARTH}&scout=off&shotscrap=${kind}`,
	frameMs: 100,
	steps: [],
	frame: 30,
	camera,
	...more
});
/** The pilot's own eyes, down at it; and over their shoulder. */
const EYES = 'pilot,0,~0,-28';
/** ...at one down by their feet. */
const DOWN = 'pilot,0,~0,-50';
const BEHIND = 'pilot,2.4,~28,-20';
const HOLDING = [{ frame: 4, down: ['KeyF'] }];

export default {
	'earth-scrap-car': at('car', 'A dead car’s open hood and engine', 'pilot,0,~0,-22', {
		frame: 30
	}),
	'earth-scrap-pump': at(
		'pump',
		'The open-panel petrol pump at the gas station',
		'pilot,0,~0,-24',
		{
			frame: 30
		}
	),
	'earth-scrap-pump-empty': at('pump:empty', 'The emptied petrol pump', 'pilot,0,~0,-24', {
		frame: 20
	}),
	'earth-scrap-rubble': at('rubble', 'A heap in a ruin', DOWN, { frame: 24 }),
	'earth-scrap-copier': at('copier', 'A printer in the office or ruined shop', EYES, { frame: 29 }),
	'earth-scrap-copier-empty': at('copier:empty', 'An emptied copier', EYES, { frame: 20 }),
	'earth-scrap-dumpster': at('dumpster', 'An overturned rusty dumpster', 'pilot,0,~0,-34', {
		frame: 28
	}),
	'earth-scrap-dumpster-empty': at(
		'dumpster:empty',
		'An emptied overturned dumpster',
		'pilot,0,~0,-34',
		{ frame: 20 }
	),
	'earth-scrap-transformer': at('transformer', 'A transformer cabinet', EYES, { frame: 50 }),
	'earth-scrap-generator': at('generator', 'A generator', EYES, { frame: 53 }),
	'earth-scrap-pipes': at('pipes', 'Exposed wiring and pipes on a wall', EYES, { frame: 47 }),
	'earth-scrap-pipes-empty': at('pipes:empty', 'Emptied wall wiring and pipes', EYES, {
		frame: 20
	}),
	'earth-scrap-panel': at('panel', 'An open panel on a wall', EYES, { frame: 22 }),
	'earth-scrap-panel-empty': at('panel:empty', 'An emptied wall panel', EYES, { frame: 20 }),
	'earth-scrap-floorpipes': at('floorpipes', 'Exposed pipes in a shallow floor patch', DOWN, {
		frame: 30
	}),
	'earth-scrap-floorpipes-empty': at('floorpipes:empty', 'An emptied floor pipe patch', DOWN, {
		frame: 20
	}),
	'earth-scrap-server': at('server', 'A server rack in the corporate office', 'pilot,0,~0,-14', {
		frame: 30
	}),
	'earth-scrap-server-empty': at(
		'server:empty',
		'An emptied server rack in the corporate office',
		'pilot,0,~0,-14',
		{ frame: 20 }
	),
	'earth-scrap-ac': at(
		'ac',
		'Rooftop air conditioner cluster on the corporate office',
		'pilot,0,~0,-24',
		{
			frame: 30
		}
	),
	'earth-scrap-ac-empty': at(
		'ac:empty',
		'Emptied rooftop air conditioner cluster',
		'pilot,0,~0,-24',
		{ frame: 20 }
	),
	'earth-scrap-office-stair': at(
		'ac',
		'Corporate office roof and exterior metal stair',
		'pilot,24,~-26,-16',
		{ frame: 20 }
	),
	'earth-scrap-alpha': at(
		'alpha',
		'Wrecked grey Alpha Fighter back half in dirt mound',
		'pilot,3.2,~26,-16',
		{
			frame: 38
		}
	),
	'earth-scrap-alpha-empty': at(
		'alpha:empty',
		'Emptied wrecked grey Alpha Fighter',
		'pilot,3.2,~26,-16',
		{ frame: 20 }
	),
	'earth-scrap-alpha-street': at(
		'alpha:far',
		'Wrecked grey Alpha Fighter seen from down the street',
		'pilot,14,~18,-8',
		{ frame: 38 }
	),
	'earth-scrap-mower': at('mower', 'Broken lawn mower in a yard', 'pilot,0,~0,-44', {
		frame: 30
	}),
	'earth-scrap-mower-empty': at('mower:empty', 'Emptied lawn mower', 'pilot,0,~0,-44', {
		frame: 20
	}),
	'earth-scrap-radio': at('radio', 'Abandoned field radio table', 'pilot,0,~0,-24', {
		frame: 30
	}),
	'earth-scrap-radio-empty': at('radio:empty', 'Emptied field radio table', 'pilot,0,~0,-24', {
		frame: 20
	}),
	'earth-scrap-forklift': at('forklift', 'Wrecked forklift by the warehouse', 'pilot,0,~0,-18', {
		frame: 30
	}),
	'earth-scrap-forklift-empty': at('forklift:empty', 'Emptied forklift', 'pilot,0,~0,-18', {
		frame: 20
	}),
	'earth-scrap-airstation': at('airstation', 'Gas station tyre air stand', 'pilot,0,~0,-20', {
		frame: 30
	}),
	'earth-scrap-airstation-empty': at(
		'airstation:empty',
		'Emptied tyre air stand',
		'pilot,0,~0,-20',
		{ frame: 20 }
	),
	'earth-scrap-scooter': at('scooter', 'Dead scooter at the kerb', 'pilot,0,~0,-38', {
		frame: 30
	}),
	'earth-scrap-scooter-empty': at('scooter:empty', 'Emptied scooter', 'pilot,0,~0,-38', {
		frame: 20
	}),
	'earth-scrap-fridge': at('fridge', 'A fridge', EYES, { frame: 57 }),
	'earth-scrap-room': at('tv:far', 'The shine across a room', 'pilot,0,~0,-6', { frame: 44 }),
	'earth-scrap-street': at('car:far', 'The shine on a wreck in the street', 'pilot,0,~0,-6', {
		frame: 45
	}),
	'earth-scrap-hold': at('car', 'Half way through a salvage', BEHIND, {
		steps: HOLDING,
		frame: 18,
		hud: true
	}),
	'earth-scrap-again': at('car', 'Let go half way and begun again, the ring from empty', BEHIND, {
		steps: [
			{ frame: 4, down: ['KeyF'] },
			{ frame: 18, up: ['KeyF'] },
			{ frame: 24, down: ['KeyF'] }
		],
		frame: 29,
		hud: true
	}),
	'earth-scrap-out': at('car', 'The scrap coming out', 'pilot,2.6,~100,-14', {
		steps: HOLDING,
		frame: 31,
		hud: true
	}),
	'earth-scrap-got': at('car', 'What was got', BEHIND, { steps: HOLDING, frame: 39, hud: true }),
	'earth-scrap-empty': at(
		'car:empty',
		'An emptied car with open bare engine bay',
		'pilot,0,~0,-22',
		{
			frame: 20
		}
	)
} satisfies Record<string, Scenario>;
