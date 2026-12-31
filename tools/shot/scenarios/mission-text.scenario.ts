import { openingBike, openingCell, openingStart } from '../../../src/core/earth/opening.ts';
import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 320;

/**
 * Mission text in space (#3829): each line on a computer and on a phone held
 * upright. The lost ones turn away and fly off: the intruder, or the
 * hole, is behind them, so the marker is the arrow at the screen's edge.
 */
const chase = 'intro=0&missiontext=every';
const breach = 'intro=0&mission=entry&missiontext=every';
const ROUND: Step[] = [
	{ frame: 4, down: ['KeyA'] },
	{ frame: 14, up: ['KeyA'] }
];
const frameMs = 100;

/**
 * In the yard on Earth (#3830), from a press that skips the landing. The canister
 * comes to a pilot who walks by it, on their way to the Cyclone.
 */
const yard = `${EARTH}&at=opening&missiontext=every`;
/** A pilot at a spot, looking at another. */
const pilot = (at: { x: number; z: number }, to: { x: number; z: number }) =>
	`${yard}&shotpilot=${at.x.toFixed(2)}:0:${at.z.toFixed(2)}:${((Math.atan2(to.x - at.x, to.z - at.z) * 180) / Math.PI).toFixed(1)}`;
const cell = openingCell();
/** By the canister, looking past it at the Cyclone. */
const fetched = pilot({ x: cell.x + 0.2, z: cell.z + 1 }, openingBike());
/** Out from behind the crates, the canister's beam ahead. */
const out = pilot({ x: openingStart().x + 1.6, z: openingStart().z - 1.9 }, cell);
const SKIP: Step[] = [
	{ frame: 9, down: ['KeyF'] },
	{ frame: 10, up: ['KeyF'] }
];
const FETCH: Step[] = [...SKIP, { frame: 14, down: ['KeyW'] }, { frame: 60, up: ['KeyW'] }];
const POUR: Step[] = [...FETCH, { frame: 64, down: ['KeyF'] }, { frame: 75, up: ['KeyF'] }];
/** A press that is no hold: they get on it dry (#4095). */
const TRY: Step[] = [...FETCH, { frame: 130, down: ['KeyF'] }, { frame: 131, up: ['KeyF'] }];
const YARD: Record<string, Scenario> = {
	fuel: {
		about:
			'Mission text on Earth (#3830): "Find fuel", a couple of seconds after the yard is theirs',
		query: out,
		frame: 45,
		steps: SKIP
	},
	refuel: {
		about: 'Mission text on Earth (#3830): "Refuel the Cyclone", the canister on their belt',
		query: fetched,
		frame: 40,
		steps: [...SKIP, { frame: 14, down: ['KeyW'] }, { frame: 36, up: ['KeyW'] }]
	},
	'refuel-again': {
		about: 'The same come back after a while (#3830), the Cyclone marked',
		query: fetched,
		frame: 390,
		steps: [...SKIP, { frame: 14, down: ['KeyW'] }, { frame: 24, up: ['KeyW'] }]
	},
	'refuel-dry': {
		about: 'The same at once, at a press on the dry Cyclone (#3830)',
		query: fetched,
		frame: 136,
		steps: TRY
	},
	board: {
		about: 'Mission text on Earth (#3830): "Get on the Cyclone", ten seconds after filling it',
		query: fetched,
		frame: 190,
		steps: POUR
	}
};
const onEarth = Object.fromEntries(
	Object.entries(YARD).flatMap(([name, shot]): [string, Scenario][] => [
		[`mission-${name}`, { ...shot, frameMs, hud: true }],
		[
			`mission-${name}-phone`,
			{
				...shot,
				about: `${shot.about}, on a phone held upright`,
				frameMs,
				hud: true,
				device: 'phone'
			}
		]
	])
);

export default {
	'mission-chase': {
		about: 'Mission text (#3829): "Chase the intruder" as the controls become yours',
		query: chase,
		frameMs,
		frame: 20,
		hud: true
	},
	'mission-chase-phone': {
		about: 'The same on a phone held upright',
		query: chase,
		frameMs,
		frame: 20,
		hud: true,
		device: 'phone'
	},
	'mission-breach': {
		about:
			'Mission text (#3829): the breach line, up for a player who flew off, the marker an arrow',
		query: breach,
		frameMs: 200,
		steps: ROUND,
		frame: 76,
		hud: true
	},
	'mission-breach-hover': {
		about: 'The same, hanging still in Guardian with the hole ahead: the marker is on it',
		query: breach,
		frameMs: 200,
		steps: [{ frame: 4, press: ['KeyX'] }],
		frame: 76,
		hud: true
	},
	'mission-breach-phone': {
		about: 'The breach line on a phone held upright, on two rows',
		query: breach,
		frameMs,
		frame: 160,
		steps: [{ frame: 6, tap: '#transform' }],
		hud: true,
		device: 'phone'
	},
	'mission-breach-landscape': {
		about: 'The breach line on a phone on its side',
		query: breach,
		frameMs,
		frame: 160,
		steps: [{ frame: 6, tap: '#transform' }],
		hud: true,
		device: 'phone-landscape'
	},
	...onEarth
} satisfies Record<string, Scenario>;
