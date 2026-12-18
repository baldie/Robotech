import { TinyDecide } from './tinydecide.js';
self.onunhandledrejection = (event) => self.postMessage({ error: String(event.reason) });
self.onmessage = async ({ data: rounds }) => {
	const start = performance.now();
	const meta = await (await fetch('meta.json')).json();
	const m = new TinyDecide(meta, await (await fetch('model.bin')).arrayBuffer());

	const head = await (await fetch('head.json')).json();
	const weights = ['A', 'O'].map((k) => m.w('h.' + k + '.0.weight'));
	const originals = weights.map((w) => w.slice());
	const tuned = [head.A, head.O];
	for (const [i, w] of tuned.entries())
		if (w.length !== weights[i].length || !w.every(Number.isFinite))
			throw Error('Invalid projection');
	const load_ms = performance.now() - start;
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

	const rows = [];
	const hidden = m.hidden.bind(m);
	for (const prefix of ['', 'City patrol. '])
		for (const [i, s] of cases.entries())
			for (let j = 0; j < rounds; j++) {
				const options = actions.slice(j).concat(actions.slice(0, j));
				const req = {
					state: prefix + s,
					questions: [{ type: 'choice', text: 'What should the soldier do next?', options }]
				};
				let cached;
				m.hidden = (enc) => (cached ??= hidden(enc));
				function pick(pair) {
					weights.forEach((w, k) => w.set(pair[k]));
					return (m.answer(req).answers[0].pick + j) % actions.length;
				}
				const t = performance.now();
				const before = pick(originals);
				const ms = performance.now() - t;
				rows.push({ case: i, prefix, rotation: j, before, ms, after: pick(tuned) });
			}
	self.postMessage({ rows, load_ms });
};
