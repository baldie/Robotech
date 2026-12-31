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
	'invid-pose-replay': show(
		'replay:swarm:gap:5',
		'Five Scouts coming through a gap, by the game’s own rules',
		'&posespeed=0.5&poseview=street'
	)
} satisfies Record<string, Scenario>;
