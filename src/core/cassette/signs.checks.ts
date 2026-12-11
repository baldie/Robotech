// The check that the record store's signs hang on its own building's face
// (#783), shared by signs.test.ts (a few seeds) and signs.sweep.test.ts (many).
import type { CityLayout } from '../city/layout';
import { doorFace, SIGN_OFF_FACE, type StoreSign } from './signs';
import type { Shop } from './sites';

/**
 * Why a sign is not on its shop's face, or null if it is: it stands no more
 * than SIGN_OFF_FACE out of the face of the door's wall (never behind it),
 * its whole width within that face's ends, its whole height within the
 * storey's, and clear of the doorway.
 */
export function offFace(layout: CityLayout, shop: Shop, sign: StoreSign): string | null {
	const face = doorFace(layout, shop);
	if (!face) return 'no face for the door';
	const { a, b, out } = face.facet;
	const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
	const along = [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as const;
	const rx = sign.x - a[0],
		rz = sign.z - a[1];
	const off = rx * out[0] + rz * out[1];
	if (off < -1e-6 || off > SIGN_OFF_FACE) return `${off.toFixed(2)} m off the face`;
	const t = rx * along[0] + rz * along[1];
	if (t - sign.w / 2 < -1e-6 || t + sign.w / 2 > L + 1e-6)
		return `past the face's end (${(t - sign.w / 2).toFixed(2)}..${(t + sign.w / 2).toFixed(2)} of 0..${L.toFixed(2)})`;
	if (sign.y - sign.h / 2 < face.y0 || sign.y + sign.h / 2 > face.y1)
		return `outside the storey (${(sign.y - sign.h / 2).toFixed(2)}..${(sign.y + sign.h / 2).toFixed(2)})`;
	const { door } = shop;
	const d0 = (door.a[0] - a[0]) * along[0] + (door.a[1] - a[1]) * along[1];
	const d1 = (door.b[0] - a[0]) * along[0] + (door.b[1] - a[1]) * along[1];
	const across = t + sign.w / 2 > Math.min(d0, d1) && t - sign.w / 2 < Math.max(d0, d1);
	const up = sign.y - sign.h / 2 < door.y1 && sign.y + sign.h / 2 > door.y0;
	if (across && up) return 'in the doorway';
	return null;
}
