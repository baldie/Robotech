import { toggle } from '../experimentEntry';

// `?biomecard=on` (core/biomeCard pickBiomeCard, render/biomeReady, ui/biomeCard): `sim`.
// After the start, black with the biome's name until the renderer is ready, then a fade,
// and only then does the run's clock start (#1756).
export const order = 110;

export default toggle({
	param: 'biomecard',
	on: 'on',
	label: 'Biome card',
	about:
		"After you start, black with the place's name until everything has loaded, then a fade in; the clock starts after it",
	issue: 1756
});
