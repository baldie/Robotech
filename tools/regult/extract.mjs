import process from 'node:process';
import { readFileSync, writeFileSync } from 'node:fs';
import { TinyDecide } from './tinydecide.js';
// Verify the exported head on the cached, normalized encoder outputs.
if (process.argv.includes('--verify')) {
	const { A, O } = JSON.parse(readFileSync('head.json'));
	const { rows, dh, scale } = JSON.parse(readFileSync('features.json'));
	const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
	function project(w, x) {
		if (w.length !== dh * x.length || !w.every(Number.isFinite)) throw Error('invalid projection');
		return Float32Array.from({ length: dh }, (_, i) =>
			dot(x, w.slice(i * x.length, (i + 1) * x.length))
		);
	}
	const scores = rows.map(({ q, opts }) => {
		const query = project(A, q);
		return opts.map((x) => scale * dot(query, project(O, x)));
	});
	writeFileSync('restored.json', JSON.stringify(scores));
	process.exit(0);
}
const m = new TinyDecide(
	JSON.parse(readFileSync('meta.json')),
	Uint8Array.from(readFileSync('model.bin')).buffer
);
const actions = [
	'Attack the visible enemy',
	'Search the last known building',
	'Take cover',
	'Investigate the sound',
	'Resume patrol'
];
const cases = [
	'Enemy in clear view, in range. Shields full. Safe to fire.',
	'Enemy firing in the open, clear shot. Armor intact.',
	'Enemy vanished inside a building. No exit observed. No other clues.',
	'Lost sight of the pilot entering a warehouse. No sound since.',
	'Shields gone. Taking heavy fire. Solid cover nearby.',
	'Armor critically damaged under fire. A wall offers protection.',
	'Unfamiliar music nearby. No threat. Never heard this before.',
	'First car alarm nearby. No enemy contact. Safe to approach.',
	'Familiar car alarm already checked many times. No threat. Patrol unfinished.',
	'Quiet street. No contact or clues. Search complete. Patrol unfinished.'
];

const train = [
	[
		'Clear shot at the enemy, guns ready.',
		'Hostile visible at close range. No danger.',
		'Pilot in sight. Weapons ready.',
		'Target moving across open road. Full shields.',
		'Clear line of fire on hostile unit.'
	],
	[
		'Last seen entering a shop. No further clues.',
		'Lost contact in a tower. No observed exit.',
		'Pilot entered an office and disappeared.',
		'Opponent vanished inside the store.',
		'Enemy entered a school. No further sightings.'
	],
	[
		'Hit badly under fire, shelter close.',
		'Shields down. Under attack near a wall.',
		'Low armor. Incoming rockets. Shelter nearby.',
		'Damaged and exposed under heavy fire.',
		'Enemy firing at me. Shields depleted. Safe alley nearby.'
	],
	[
		'New music heard nearby. Street safe.',
		'First car alarm. No hostiles detected.',
		'Strange singing from window. No danger.',
		'Heard Minmay again. Area safe.',
		'Unfamiliar noise behind a car. Quiet otherwise.'
	],
	[
		'Routine patrol. Nothing unusual.',
		'Known harmless alarm again. No danger.',
		'Street clear. No clues or threats.',
		'Nothing new. Area checked and clear.',
		'Familiar noise already checked. No new orders.'
	]
];
const rows = [];
// Split before augmentation. Keep the ten historical prompts unchanged.
let seed = 2099;
const prefixes = [
	'',
	'On patrol. ',
	'Street corner. ',
	'Downtown. ',
	'Sector clear earlier. ',
	'Near a tower. ',
	'City center. ',
	'Market district. '
];
for (const [i, text] of [...cases, ...train.flat()].entries()) {
	for (const prefix of i < cases.length ? [''] : prefixes) {
		const state = prefix + text;
		const order = actions.map((_, k) => k);
		if (i >= cases.length)
			for (let k = order.length - 1; k > 0; k--) {
				seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
				const j = seed % (k + 1);
				[order[k], order[j]] = [order[j], order[k]];
			}
		const target = i < 10 ? Math.floor(i / 2) : Math.floor((i - 10) / 5);
		const start = performance.now();
		const answer = m.answer({
			state,
			questions: [
				{
					type: 'choice',
					text: 'What should the soldier do next?',
					options: order.map((k) => actions[k])
				}
			]
		}).answers[0];
		rows.push({
			state,
			split: i < 10 ? 'test' : 'train',
			order,
			label: order.indexOf(target),
			...m.features,
			z: answer.z0,
			ms: performance.now() - start
		});
	}
}
const dh = m.cfg.dh_head;
writeFileSync(
	'features.json',
	JSON.stringify({
		actions,
		rows,
		dh,
		scale: Math.exp(m.w('h.scale')[0]) / Math.sqrt(dh) / m.meta.temp[0],
		A: Array.from(m.w('h.A.0.weight')),
		O: Array.from(m.w('h.O.0.weight'))
	})
);
