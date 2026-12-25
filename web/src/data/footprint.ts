/**
 * How the facilities of a cluster hang together (pipeline candidates.py, `footprints`). They are
 * chained: a facility joins when it is within 20 km of any member, so two of them can be further
 * apart than that. "Within 20 km" on its own would be wrong for Maritsa East 2 and Dan F.
 */
export const CHAINED = "each within 20 km of another in the group";
