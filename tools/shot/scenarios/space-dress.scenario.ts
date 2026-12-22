import { type Scenario } from './common.ts';

export const order = 212;

// The intruder chase dressed with EH98 kit pieces (#1023, Options >
// Experimental > Space chase dressing). Each moment takes its option's word;
// run it again with `spacedress=off` in place of it for today's bare chase.
export default {
	'space-dress-wreck': {
		about:
			'Space chase dressing, A Wreckage (#1023): lined up on the breach, the fighter among the plates, struts and containers adrift down the way in',
		query: 'intro=0&at=breach&spacedress=wreck',
		frame: 30
	},
	'space-dress-wreck-way': {
		about:
			'Space chase dressing, A Wreckage (#1023): down the way in between the carriers, the intruder’s line, from just inside its mouth',
		query: 'intro=0&spacedress=wreck',
		frame: 30,
		camera: '-300:-620:-355,160,-90,-3'
	},
	'space-dress-deck': {
		about:
			'Space chase dressing, B Deck stores (#1023): on the Prometheus deck, UN Spacy containers, generators, floodlights and trucks off the launch lane',
		query: 'intro=0&at=deck&spacedress=deck',
		frame: 30
	},
	'space-dress-rim': {
		about:
			'Space chase dressing, C Torn hull (#1023): the breach blown open, plates peeled up and struts bared round the wound',
		query: 'intro=0&at=breach&mission=entry&spacedress=rim',
		frame: 20,
		camera: '-1500:-630:-1135,200,160,-8'
	}
} satisfies Record<string, Scenario>;
