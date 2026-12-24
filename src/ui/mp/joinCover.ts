/** The black over a join (#2876). A stub: main shows nothing while a world is joined. */
import type { CardName } from '../../core/biomeCard/card';
import type { BiomeCardView } from '../biomeCard';

export interface JoinCover {
	readonly up: boolean;
	raise(): void;
	lower(): void;
}

export function createJoinCover(_view: BiomeCardView, _city: CardName, _page: CardName): JoinCover {
	return { up: false, raise() {}, lower() {} };
}
