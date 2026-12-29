/** One trainable entry in the repertoire list: a single chapter of a study. */
export interface Repertoire {
	id: string;
	name: string;
	pgn: string;
}

/** A Lichess study and the chapters imported from it. */
export interface Study {
	id: string;
	name: string;
	chapters: Repertoire[];
	/** IDs of chapters the user deleted, so that updating doesn't bring them back. */
	deletedIds?: string[];
}
