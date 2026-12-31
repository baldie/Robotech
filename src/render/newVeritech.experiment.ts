import { toggle } from '../core/experimentEntry';

// `?newveritech=on` (./newVeritech pickNewVeritech): `view`.
// Players read "jet fighter", never "Veritech" (Decision 0025).
export const order = 292;

export default toggle({
	param: 'newveritech',
	on: 'on',
	label: 'New jet fighter',
	about:
		'Your jet fighter, and every other player’s, in Rick Hunter’s white and red, with a new body in all three forms',
	issue: 4282,
	tag: 'view'
});
