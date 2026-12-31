import { EARTH, type Scenario } from './common.ts';

export const order = 1583.5;

/** The Earth rider `harm` hurt (#4072), as `?shothurt=` stages them; they mend from 6 s on. */
const hurt = (about: string, harm: number, more: Partial<Scenario> = {}): Scenario => ({
	about: `The Earth rider's smudges (#4072): ${about}`,
	query: `${EARTH}&scout=off&shothurt=${harm}`,
	frame: 24,
	camera: 'pilot,2.6,~155,-4,1',
	...more
});
const riding = (harm: number) => `${EARTH}&scout=off&shotdrive=whole&shothurt=${harm}`;

export default {
	'earth-smudges-light': hurt('one claw in, brown', 0.33),
	'earth-smudges-heavy': hurt('two claws in, red beside the brown', 0.67),
	'earth-smudges-worst': hurt('all but lost', 0.95),
	'earth-smudges-behind': hurt('two claws in, from the game’s own side', 0.67, {
		camera: 'pilot,2.6,~20,-6,1'
	}),
	'earth-smudges-mending': hurt('two claws in, 16 s on: the red gone, the brown going', 0.67, {
		frameMs: 200,
		frame: 80
	}),
	'earth-smudges-mended': hurt('two claws in, 28 s on: clean again', 0.67, {
		frameMs: 200,
		frame: 140
	}),
	'earth-smudges-ridden': hurt('in the saddle', 0.67, {
		query: riding(0.67),
		camera: 'pilot,2.6,~40,-12,1'
	}),
	'earth-smudges-armour': hurt('none in the armour', 0.67, {
		query: riding(0.67),
		steps: [
			{ frame: 6, down: ['KeyX'] },
			{ frame: 9, up: ['KeyX'] }
		],
		frame: 80,
		camera: 'pilot,3.6,~155,-4,1'
	}),
	'earth-smudges-unfolded': hurt('out of the armour, as they went in', 0.67, {
		query: riding(0.67),
		steps: [
			{ frame: 6, down: ['KeyX'] },
			{ frame: 9, up: ['KeyX'] },
			{ frame: 80, down: ['KeyX'] },
			{ frame: 83, up: ['KeyX'] }
		],
		frame: 150,
		camera: 'pilot,2.6,~40,-12,1'
	})
} satisfies Record<string, Scenario>;
