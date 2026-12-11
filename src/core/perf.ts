/**
 * `?perf=` (#795, debug and the city bench only): `on` installs the frame
 * probe (render/perfProbe), `hold` also freezes the run from its first frame,
 * so a flying pose holds still and every frame draws the same picture.
 */
export function pickPerf(search: string): 'off' | 'on' | 'hold' {
	const raw = new URLSearchParams(search).get('perf')?.trim().toLowerCase();
	if (raw === 'hold') return 'hold';
	return raw === 'on' || raw === '1' || raw === 'true' ? 'on' : 'off';
}
