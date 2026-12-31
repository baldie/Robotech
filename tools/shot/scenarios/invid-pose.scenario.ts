import { EARTH, type Scenario } from './common.ts';

export const order = 1605;

/**
 * The Invid pose viewer (#4054, src/render/invidPoses/README.md), with no other Invid about.
 * Each plays at its speed from its first frame, so `--frames <n> --every <k>` is the same
 * strip each time. Pictures of enemy designs are looked at and never uploaded.
 */
const show = (what: string, about: string, more = '', rest: Partial<Scenario> = {}): Scenario => ({
	about: `${about} (#4054)`,
	query: `${EARTH}&scout=off&invidpose=${what}${more}`,
	frame: 60,
	...rest
});

export default {
	'invid-pose-patrol-notice': show(
		'scout:patrol,scout:notice',
		'A Scout on its rounds beside one that notices something, close'
	),
	'invid-pose-patrol-notice-street': show(
		'scout:patrol,scout:notice',
		'The same two from down the street',
		'&poseview=street'
	),
	'invid-pose-limp-flinch': show(
		'scout:limp,scout:flinch',
		'A limping Scout beside one that is hit: what a curious one must not look like'
	),
	'invid-pose-limp-down': show(
		'scout:limp,scout:down',
		'A badly hurt Scout beside a dead one, lying flat: each wears its damage (#4097)',
		'&poseat=2400',
		{ frame: 8 }
	),
	'invid-pose-limp-down-street': show(
		'scout:limp,scout:down',
		'The same two from down the street',
		'&poseat=2400&poseview=street',
		{ frame: 8 }
	),
	'invid-pose-windup-search': show(
		'scout:windup,scout:search',
		'A Scout’s claw wind-up beside one searching'
	),
	'invid-pose-lineup': show(
		'scout:notice',
		'Sixteen Scouts notice something, each a little after the last',
		'&posecount=16&posewalk=spot&poseat=1600',
		{ frame: 8 }
	),
	'invid-pose-lineup-street': show(
		'scout:notice',
		'The sixteen from down the street',
		'&posecount=16&posewalk=spot&poseat=1600&poseview=street',
		{ frame: 8 }
	),
	'invid-pose-commanders': show(
		'soldier:point,royal:point',
		'A Soldier and a Royal Command Battloid call and point',
		'&posespeed=0.5'
	),
	'invid-pose-curious': show(
		'scout:curious',
		'A Scout looks at something, goes to see and feels at it (#4061)',
		'&poseview=front&posewalk=spot'
	),
	'invid-pose-curious-limp': show(
		'scout:limp,scout:curious',
		'A limping Scout beside a curious one',
		'&poseview=front'
	),
	'invid-pose-curious-limp-street': show(
		'scout:limp,scout:curious',
		'The same two from down the street',
		'&poseview=street'
	),
	'invid-pose-curious-claw': show(
		'scout:windup,scout:curiousclaw',
		'A claw wind-up beside one that is curious first',
		'&poseview=front'
	),
	'invid-pose-curious-blocked': show(
		'scout:curious,scout:blocked',
		'One that feels at a thing beside one with something solid in its way',
		'&poseview=front'
	),
	'invid-pose-startle': show(
		'scout:flinch,scout:startle',
		'A Scout that is hit beside one that is startled',
		'&poseview=front'
	),
	'invid-pose-idle-lineup': show(
		'scout:idle',
		'Sixteen Scouts stop on their rounds, each in its own time',
		'&posecount=16&posewalk=spot&poseat=1300',
		{ frame: 8 }
	),
	'invid-pose-replay': show(
		'replay:swarm:gap:5',
		'Five Scouts coming through a gap, by the game’s own rules',
		'&posespeed=0.5&poseview=street'
	),
	// An order given and got, each beside what it must not be taken for (#4060). The whole of
	// each: `--no-hud --frames 5 --every 20`.
	'invid-orders-soldier': show(
		'soldier:orders,soldier:windup',
		'A Soldier calls and points to one side, beside one that fires',
		'&posespeed=2&poseview=street',
		{ frame: 100 }
	),
	'invid-orders-royal': show(
		'royal:orders,royal:guard',
		'A Royal calls and points, beside one with its shields up',
		'&posespeed=2&poseview=street',
		{ frame: 100 }
	),
	'invid-orders-royal-pods': show(
		'royal:orders,royal:pods',
		'The same beside one that opens its pods',
		'&posespeed=2&poseview=street',
		{ frame: 100 }
	),
	'invid-orders-royal-land': show(
		'royal:wonder,royal:land',
		'A Royal looks round at something, beside one that lands',
		'&posespeed=2&poseview=street',
		{ frame: 100 }
	),
	'invid-orders-soldier-heeds': show(
		'soldier:heed,soldier:lost',
		'A Soldier called and sent, beside one whose leader falls',
		'&posespeed=2&poseview=street',
		{ frame: 100 }
	),
	'invid-orders-trooper': show(
		'trooper:heed,trooper:land',
		'A Shock Trooper called and sent, beside one that lands',
		'&posespeed=2&poseview=street',
		{ frame: 100 }
	),
	'invid-orders-trooper-dig': show(
		'trooper:lost,trooper:rise',
		'A Shock Trooper whose leader falls, beside one climbing out of the ground',
		'&posespeed=2&poseview=street',
		{ frame: 100 }
	),
	'invid-orders-enforcer': show(
		'enforcer:heed,enforcer:windup',
		'An Enforcer called and sent, beside one that fires',
		'&posespeed=2&poseview=street',
		{ frame: 100 }
	),
	'invid-orders-replay': show(
		'replay:orders:24',
		'A Soldier sends five Scouts, by the game’s own rules',
		'&posespeed=2&poseview=street',
		{ frame: 100 }
	)
} satisfies Record<string, Scenario>;
