import { toggle } from '../experimentEntry';

// `?mptabs=on` (core/net/mpTabs pickMpTabs, render/mp/tabs): a `sim` switch. Multiplayer
// phase 1a's tracer (#1556): open two windows, and each sees the other's Veritech; each
// page's own run is a city visit with the waves off while it is on.
export const order = 30;

export default toggle({
	param: 'mptabs',
	on: 'on',
	label: 'Multiplayer tracer: two tabs',
	about:
		"Open the game in two windows side by side: each sees the other's Veritech, tinted and named. A city visit with no waves; one pilot at a time (the window you clicked flies)",
	issue: 1556
});
