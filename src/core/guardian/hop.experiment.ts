import { choice } from '../experimentEntry';

// `?hop=high` (core/guardian/hop pickHopTuning): `sim`.
// Battloid's thruster hop (#2354, from #2313): A today's (about 12 m, 1.7 s up,
// 3.3 s in the air), B high (about 20 m, 1.07 s up, 2.1 s in the air, heavier fall).
export const order = 193;

export default choice({
	param: 'hop',
	label: 'Battloid hop',
	about:
		"Battloid's thruster hop: Current (about 12 m, floaty) or High (about 20 m, onto most mid-rise roofs, up fast and down hard)",
	issue: 2354,
	options: [
		{ value: 'current', label: 'A Current' },
		{ value: 'high', label: 'B High' }
	]
});
