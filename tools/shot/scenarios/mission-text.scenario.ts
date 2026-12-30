import type { Step } from '../../visual/capture.ts';
import { type Scenario } from './common.ts';

export const order = 320;

/**
 * Mission text in space (#3829): each line on a computer and on a phone held
 * upright. The lost ones turn right round and fly off: the intruder, or the
 * hole, is behind them, so the marker is the arrow at the screen's edge.
 */
const chase = 'intro=0&missiontext=every';
const breach = 'intro=0&mission=entry&missiontext=every';
const ROUND: Step[] = [
	{ frame: 4, down: ['ArrowLeft'] },
	{ frame: 40, up: ['ArrowLeft'] }
];
const frameMs = 100;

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
		frameMs,
		steps: ROUND,
		frame: 125,
		hud: true
	},
	'mission-breach-hover': {
		about: 'The same, hanging still in Guardian with the hole ahead: the marker is on it',
		query: breach,
		frameMs,
		steps: [{ frame: 4, press: ['KeyX'] }],
		frame: 125,
		hud: true
	},
	'mission-breach-phone': {
		about: 'The breach line on a phone held upright, on two rows',
		query: breach,
		frameMs,
		frame: 125,
		steps: [{ frame: 6, tap: '#transform' }],
		hud: true,
		device: 'phone'
	},
	'mission-breach-landscape': {
		about: 'The breach line on a phone on its side',
		query: breach,
		frameMs,
		frame: 125,
		steps: [{ frame: 6, tap: '#transform' }],
		hud: true,
		device: 'phone-landscape'
	}
} satisfies Record<string, Scenario>;
