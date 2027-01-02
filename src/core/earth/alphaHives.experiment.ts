import { toggle } from '../experimentEntry';

// `?alphahives=on` (./alphaHives pickAlphaHives; city/simCity, net/cityRules): `sim`. Shared by the Alpha and hive tickets (#4362, #4365).
export const order = 288;

export default toggle({
	param: 'alphahives',
	on: 'on',
	label: 'Alpha and hives',
	about:
		'On Earth there is a hangar somewhere among the ruins, with something under a cloth in it. Nobody tells you where. Repair it and you can fly it, as a fighter for now: open the throttle and it lifts straight up, and near its hangar, low and slow, hold Use to land. Too far out, or shot down, you lose it. While you are up, Scouts and Shock Troopers come up after you, and the Royal Command Battloids chase you with missiles: you are faster than all of them, and there are more of them than you. You can land on the sand, but not get out in the storm. Across the town an Invid hive stands in a crater, and new waves rise out of it. Flowers of Life hide you on the way in, until an engine, a shot or being seen sets off its guards. Inside is protoculture to steal, if you can get out with it: a big way in, and a low one that only a Cyclone fits. It fills up again when you beat a wave. Shock Troopers sleep in pods along its wall: shoot a pod to be rid of one, for as you put its guards down, others wake and break out. What you bring home stacks up on a bench in the hangar, and buys the jet better guns, missiles and shields: stand at the part and hold Use. Leave protoculture unguarded there and the Invid warn you, smash the doors, and carry canisters back to their hive',
	issue: 4362,
	tag: 'sim'
});
