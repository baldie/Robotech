import { choice } from '../experimentEntry';

// `?barragewarn=alarm|wail` (core/beacon/barrage pickBarrageWarn, render/city/barrageRing,
// ui/barrageSiren, ui/hud/barrageAlert): `sim` (the volley held to the warning) and `view`
// (which siren). The beacon's Destroid barrage warns first (#1618): a red ring round the
// zone, a siren, and a HUD alert for a pilot inside a building in it.
export const order = 10;

export default choice({
	param: 'barragewarn',
	label: 'Barrage warning',
	about:
		"Planting the beacon sounds a siren and draws a red ring round the Destroid's strike zone; inside a building there, the HUD tells you to get out. Pick the siren",
	issue: 1694,
	options: [
		{ value: 'off', label: 'Off' },
		{ value: 'alarm', label: 'SDF-1 alarm' },
		{ value: 'wail', label: 'SDF-1 alarm, slowed to a wail' }
	]
});
