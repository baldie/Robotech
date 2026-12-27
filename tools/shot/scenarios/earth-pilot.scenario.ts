import { EARTH, type Scenario } from './common.ts';

export const order = 1583;

/** The Earth pilot in CVR-3 armour (#2911), out in the open where a run starts. */
const pilot = (about: string, camera: string, more: Partial<Scenario> = {}): Scenario => ({
	about: `The Earth pilot's CVR-3 armour (#2911): ${about}`,
	query: `${EARTH}&scout=off`,
	frame: 24,
	camera,
	...more
});

export default {
	'earth-pilot': pilot('from behind, where the camera is', 'pilot,3.4,~0,-10,1'),
	'earth-pilot-front': pilot('from the front, the visor dark', 'pilot,3.4,~155,-4,1'),
	'earth-pilot-run': pilot('running', 'pilot,3.6,~60,-6,1', {
		steps: [{ frame: 10, down: ['KeyW'] }],
		frame: 75
	}),
	'earth-pilot-crouch': pilot('down on one knee', 'pilot,3,~60,-6,0.7', {
		steps: [{ frame: 10, down: ['KeyC'] }],
		frame: 60
	}),
	'earth-pilot-jump': pilot('in the air', 'pilot,3.6,~60,-4,1', {
		steps: [
			{ frame: 10, down: ['KeyW'] },
			{ frame: 40, press: ['Space'] }
		],
		frame: 56
	}),
	'earth-pilot-stairs': pilot("half way up a house's stairs (#3401)", 'pilot,2.8,~12,-8,1.1', {
		query: `${EARTH}&scout=off&shotpilot=73.6:0.3:16.2:0`,
		steps: [{ frame: 10, down: ['KeyW'] }],
		frame: 55
	}),
	'earth-pilot-phone': {
		about: "The Earth pilot's CVR-3 armour (#2911) on a phone, as the game draws it",
		query: EARTH,
		frame: 40,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
