import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1534;

/** Six presses of the hand blaster, sidling along the wall between them. */
const SHOTS: Step[] = [
	{ frame: 5, down: ['KeyD'] },
	...[6, 12, 18, 24, 30, 36].map((frame) => ({ frame, press: ['KeyZ'] })),
	{ frame: 37, up: ['KeyD'] }
];
const holes = (where: string, spot: string, camera: string): Scenario => ({
	about: `The hand blaster’s bullet holes in ${where} (#4099)`,
	query: `${EARTH}&scout=off&shotpilot=${spot}`,
	steps: SHOTS,
	frame: 46,
	frameMs: 48,
	camera
});

export default {
	'earth-holes-home': holes('a mobile home’s wall', '133:0:10:0', '134.5:1.6:11,0,0,-4'),
	'earth-holes-house': holes('a town house’s wall', '-135:0:139:0', '-133:1.5:139.5,0,0,-4'),
	'earth-holes-slant': holes(
		'a ruined warehouse, fired along it at a slant',
		'-284:0:-140:150',
		'-284:1.5:-141,0,160,-4'
	)
} satisfies Record<string, Scenario>;
