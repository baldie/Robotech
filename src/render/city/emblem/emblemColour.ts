import { rgb } from '../geometry';

/** The emblem's paints, as UN_Spacy_Logo.svg has them (#2346). */
export const EMBLEM_COLOUR = {
	black: rgb('#000000'),
	red: rgb('#ff0000'),
	// Under bloom's threshold (#2446): pure white glowed over the pilot standing on it.
	white: rgb('#d9dde3')
} as const;
