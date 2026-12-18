import { toggle } from '../../core/experimentEntry';

// `?hiscore=on` (ui/hud/nameEntry pickNameEntry): `view`. At a run's end with a score,
// the score and a name for it, the vulgarity filter on it (#1589 Slice 2). The shared
// board is Slice 3, on the relay; until then the name is kept for the next run's pre-fill.
export const order = 120;

export default toggle({
	param: 'hiscore',
	on: 'on',
	label: 'High score name entry',
	about:
		'When a run ends with a score, enter a name for it (pre-filled with your multiplayer name). The shared board comes later',
	issue: 1589
});
