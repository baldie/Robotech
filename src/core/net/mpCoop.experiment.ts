import { toggle } from '../experimentEntry';

// `?mpcoop=on` (core/net/mpWorld pickMpCoop): `sim`.
// The title lists shared worlds the waves come in (#3030), one wave for everybody.
export const order = 244;

export default toggle({
	param: 'mpcoop',
	on: 'on',
	label: 'Multiplayer: co-op waves',
	about:
		'Intruders attack the shared world you join from the title, and everybody in it fights them. Changes nothing in single player',
	issue: 3030
});
