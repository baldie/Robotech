import { choice } from '../experimentEntry';

// `?prefabs=old` (core/city/prefabs pickPrefabs): a `sim` switch. A few lots take Low Poly
// Tactical City's whole buildings, sealed (#1295); this keeps the generated ones everywhere.
export const order = 80;

export default choice({
	param: 'prefabs',
	label: 'Pre-built buildings',
	about:
		"Pre-built: a few lots hold a whole modelled building from a pack (a bank, city hall, shops, flats, a warehouse, a cafe, a parking garage), sealed shut. Old: every building the generator's",
	issue: 1295,
	options: [
		{ value: 'prefab', label: 'Pre-built buildings' },
		{ value: 'old', label: 'Old' }
	]
});
