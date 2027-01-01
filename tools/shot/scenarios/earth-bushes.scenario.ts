import { EARTH, type Scenario } from './common.ts';

export const order = 1732;

const at = (about: string, pilot: string, camera?: string): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotpilot=${pilot}`,
	frame: 20,
	...(camera ? { camera } : {})
});

export default {
	'earth-bushes': at(
		'The pilot among the yards’ bushes in the Earth town (#4504)',
		'-154:0:-34:-130'
	),
	'earth-bush': at(
		'A bush against a yard’s fence, close, in the shade (#4504)',
		'-157:0:-38:-120',
		'-157.5:1.6:-39,0,-130,-12'
	),
	'earth-shutters': at(
		'A worn colonial’s front, its shutters’ rails on them (#4504)',
		'-120:0:0:0',
		'-112:1.7:0,0,-20,4'
	),
	'earth-homes-far': at(
		'A colonial down the main street as its middle copy takes over (#4504)',
		'14:0:0:90',
		'20:2.2:1,0,100,1'
	)
} satisfies Record<string, Scenario>;
