/**
 * "Alpha and hives" (Options > Experimental, `?alphahives=on`): the one switch
 * every Alpha and hive ticket shares (#4362, #4365, #4366), off until David has played
 * it. A `sim` switch: it lays a hangar (./alphaHangar) and an Invid hive (./hive)
 * in the Earth town.
 */
export const pickAlphaHives = (search: string): boolean =>
	new URLSearchParams(search).get('alphahives')?.trim().toLowerCase() === 'on';
