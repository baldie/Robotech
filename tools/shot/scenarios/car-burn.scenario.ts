import { SHOT_CITY, type Scenario } from './common.ts';

/** Right after `car-lost` (480), as it sat in the old inline list. */
export const order = 481;

/**
 * A driven car emptied under the pilot (#1853), on a desktop and a phone: it
 * burns for CAR_FUSE's 5 s, then blows. `car-burn` gets out on the Use (F) 2 s
 * in and the blast comes with the pilot on foot beside it; `car-burn-seat`
 * stays at the wheel and is lost with it (#1404). 100 ms frames: the blast at
 * frame 50; `--frames 6 --every 9` is the strip, burning to the blast.
 */
const carBurnScenarios = (): Record<string, Scenario> => {
	const out: Record<string, Scenario> = {};
	for (const phone of [false, true]) {
		const tail = phone ? '-phone' : '';
		const device = phone ? { device: 'phone' as const } : {};
		out[`car-burn${tail}`] = {
			about: `A driven car emptied under the pilot (#1853)${phone ? ' on a phone' : ''}: on fire, the pilot gets out 2 s in, then the blast 5 s after the hit`,
			query: `${SHOT_CITY}&at=chase&shotdrive=dying`,
			frameMs: 100,
			steps: [{ frame: 20, press: ['KeyF'] }],
			frame: 54,
			camera: 'pilot,12,~140,-25',
			...device
		};
		out[`car-burn-seat${tail}`] = {
			about: `A driven car emptied under the pilot (#1853)${phone ? ' on a phone' : ''}: the pilot stays at the wheel; it burns 5 s, blows, and they are lost with it (#1404)`,
			query: `${SHOT_CITY}&at=chase&shotdrive=dying`,
			frameMs: 100,
			frame: 54,
			camera: 'pilot,12,~140,-25',
			...device
		};
	}
	return out;
};

export default carBurnScenarios();
