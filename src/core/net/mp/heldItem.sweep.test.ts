// Another pilot's hand in every room, on every pipe, with every holder (#3037): heldItem.test.ts is the sample.
import { describe } from 'vitest';
import { handCases, HOLDERS, ROOMS, usedUp } from './heldItem.checks';

describe.each(ROOMS)("another pilot's hand, %s on %s (#3037)", (room, _, pipe) => {
	handCases(room, pipe, HOLDERS);
	usedUp(room, pipe);
});
