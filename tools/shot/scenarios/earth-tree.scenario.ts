import { EARTH, type Scenario } from './common.ts';

export const order = 1731;

const tree = (about: string, pilot: string, camera?: string): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotpilot=${pilot}`,
	frame: 20,
	...(camera ? { camera } : {})
});

export default {
	'earth-tree': tree(
		'The pilot by a big oak in the Earth town, sunlit (#4294)',
		'-131:0:38:180',
		'pilot,6,~0,8'
	),
	'earth-tree-under': tree(
		'Up into that oak from under it, in its own shade (#4294)',
		'-133:0:19:-20',
		'pilot,0,~0,25'
	),
	'earth-tree-birch': tree('The pilot by a birch in the Earth town (#4294)', '-112:0:-60:0'),
	'earth-tree-dead': tree('The pilot by a dead tree in the ruins (#4294)', '-393:0:-250:0')
} satisfies Record<string, Scenario>;
