/**
 * `?alphahives=on` (#4362, #4365, Experimental): the hangar with an Alpha in it and the
 * Invid hive, behind one switch. Off, neither is laid. A `sim` switch.
 *
 * On its own, since the town's layout and the rules both read it.
 */
export const pickAlphaHives = (search: string): boolean =>
	new URLSearchParams(search).get('alphahives')?.trim().toLowerCase() === 'on';
