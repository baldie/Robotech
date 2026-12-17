import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 310;

export default {
	'car-dead': {
		about:
			"A driven car that died under the pilot (#810): the street's dented car, burning on its fuse (#1853), the pilot still at the wheel",
		query: `${SHOT_CITY}&at=chase&shotdrive=dying&death=off`,
		frame: 30,
		camera: 'pilot,10,~140,-25'
	}
} satisfies Record<string, Scenario>;
