import { choice } from '../experimentEntry';

// `?boomboxradar=always` (core/cassette/cassette pickBoomboxRadar; render/city/biome, ui/hud/shopMark): `view`.
// When the radar and the flight marks show the boomboxes (#2312): only once a
// disc is in hand (David's ask, the default), or from the start as #690 had it.
export const order = 223;

export default choice({
	param: 'boomboxradar',
	label: 'Boombox radar',
	about: 'Boomboxes on the radar only once you hold a Minmei disc, or always as before',
	issue: 2312,
	options: [
		{ value: 'disc', label: 'With a disc' },
		{ value: 'always', label: 'Always' }
	]
});
