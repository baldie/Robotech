import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';
import empty from './earth-empty-mount.scenario.ts';

const dry = empty['earth-empty-mount'];

export const order = 1592.7;

/** The Cyclone parked by the start, and where to stand by it: each side. */
const BIKE = { x: -291.5, z: -1.5 };
const beside = (side: number) =>
	`${EARTH}&scout=off&shotpilot=${BIKE.x}:0:${(BIKE.z + side).toFixed(1)}:${side > 0 ? 180 : 0}`;
const tap = (frame: number): Step[] => [
	{ frame, down: ['KeyF'] },
	{ frame: frame + 1, up: ['KeyF'] }
];
const swing = (
	about: string,
	frame: number,
	{
		side = 1.1,
		steps = [],
		camera
	}: { side?: number; steps?: Step[]; camera?: string | undefined } = {}
): Scenario => ({
	about,
	query: `${beside(side)}&legswing=on`,
	steps: [...tap(20), ...steps],
	frame,
	...(camera ? { camera } : { hud: true })
});
const off = tap(80);
const go: Step[] = [{ frame: 60, down: ['ShiftLeft'] }];
const at = `${BIKE.x}:0.9:${BIKE.z}`;

export default {
	'cyclone-leg-swing': swing('Swinging a leg over the Cyclone (#4086), from one side', 33),
	'cyclone-leg-swing-far': swing('The same from its other side', 33, { side: -1.1 }),
	'cyclone-leg-swing-close': swing('The same, close by', 33, { camera: `${at},3.4,40,-8` }),
	'cyclone-leg-swing-go': swing('Riding off before the leg is over (#4086)', 32, {
		steps: [{ frame: 24, down: ['ShiftLeft'] }]
	}),
	'cyclone-leg-swing-off': swing('Swinging a leg back over to get off (#4086)', 92, { steps: off }),
	'cyclone-leg-swing-empty': {
		...dry,
		about: 'Swinging a leg over the Cyclone with nothing in its tank (#4095, #4086)',
		query: `${dry.query}&legswing=on`,
		frame: 23
	},
	'cyclone-push-off': {
		about: 'Pushing the Cyclone off from a stop with both feet (#4086)',
		query: beside(1.1),
		steps: [...tap(20), ...go],
		frame: 73,
		hud: true
	},
	'cyclone-push-off-side': {
		about: 'The same, from beside it',
		query: beside(1.1),
		steps: [...tap(20), ...go],
		frame: 71,
		camera: 'pilot,4.4,~100,-8'
	}
} satisfies Record<string, Scenario>;
