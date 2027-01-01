import { fetchStudy, StudyImportError } from '#lib/lichess.ts';
import type { Repertoire, Study } from '#lib/repertoire.ts';
import {
	deleteProgress,
	loadSelectedId,
	loadStudies,
	markDeleted,
	saveStudies
} from '#lib/storage.ts';

/** The imported studies, kept in sync with local storage. */
export class Library {
	studies = $state.raw<Study[]>([]);
	selectedId = $state(loadSelectedId());
	updating = $state(false);
	error = $state('');

	get selected(): Repertoire | undefined {
		return this.studies
			.flatMap(({ chapters }) => chapters)
			.find(({ id }) => id === this.selectedId);
	}

	constructor() {
		this.reload();
	}

	/** Reads the studies back from local storage. */
	reload() {
		this.studies = loadStudies();
		this.#keepSelection();
	}

	/** Adds a study. If it's already in the library this replaces it, restoring deleted chapters. */
	add(study: Study) {
		this.error = '';
		this.#put({ ...study, addedAt: Date.now() });
		this.selectedId = study.chapters[0].id;
	}

	/** Deletes chapters by ID. A study goes too once none of its chapters are left. */
	deleteChapters(ids: string[]) {
		this.error = '';
		this.#save(
			this.studies
				.map((study) => {
					const deleted = study.chapters.filter(({ id }) => ids.includes(id));
					if (deleted.length === 0) return study;
					const deletedIds = [...(study.deletedIds ?? []), ...deleted.map(({ id }) => id)];
					return { ...withoutChapters(study, deletedIds), savedAt: Date.now() };
				})
				.filter(({ chapters }) => chapters.length > 0)
		);
		this.#keepSelection();
	}

	/** Refetches every study from Lichess. A study that fails to update keeps its saved version. */
	async update() {
		if (this.updating) return;
		this.updating = true;
		this.error = '';
		const errors: string[] = [];

		// One at a time, because Lichess asks API clients not to send parallel requests.
		for (const { id, name } of this.studies) {
			if (!this.#find(id)) continue;
			try {
				const fetched = await fetchStudy(id);
				// Looked up after the download, since chapters may have been deleted in the meantime.
				const current = this.#find(id);
				if (!current) continue;
				const { deletedIds = [], addedAt } = current;
				const study = { ...withoutChapters(fetched, deletedIds), addedAt };
				if (study.chapters.length > 0) this.#put(study);
				else this.#save(this.studies.filter((existing) => existing.id !== id));
				this.#keepSelection(study.chapters[0]?.id);
			} catch (cause) {
				if (!(cause instanceof StudyImportError)) {
					this.updating = false;
					throw cause;
				}
				if (!cause.studyOnly) {
					// Lichess is unreachable or refusing requests, so the rest would fail too.
					errors.push(cause.message);
					break;
				}
				errors.push(`“${name}” wasn't updated: it's no longer public or has no chapters.`);
			}
		}

		// Keeps any storage error set while saving.
		this.error = [this.error, ...errors].filter(Boolean).join(' ');
		this.updating = false;
	}

	#put(added: Study) {
		const study = { ...added, savedAt: Date.now() };
		this.#save(
			this.#find(study.id)
				? this.studies.map((existing) => (existing.id === study.id ? study : existing))
				: [...this.studies, study]
		);
	}

	#find(id: string): Study | undefined {
		return this.studies.find((study) => study.id === id);
	}

	#save(studies: Study[]) {
		const kept = chapterIds(studies);
		for (const id of chapterIds(this.studies)) if (!kept.includes(id)) deleteProgress(id);
		const gone = this.studies.filter(({ id }) => !studies.some((study) => study.id === id));
		markDeleted({ studies: gone.map(({ id }) => id) });
		this.studies = studies;
		if (!saveStudies(studies)) {
			this.error = "Couldn't save to this browser's storage. Changes will be lost on reload.";
		}
	}

	/** Selects another chapter if the selected one no longer exists. */
	#keepSelection(fallbackId = this.studies[0]?.chapters[0].id) {
		const exists = this.studies.some(({ chapters }) =>
			chapters.some(({ id }) => id === this.selectedId)
		);
		if (!exists) this.selectedId = fallbackId;
	}
}

function chapterIds(studies: Study[]): string[] {
	return studies.flatMap(({ chapters }) => chapters.map(({ id }) => id));
}

function withoutChapters(study: Study, deletedIds: string[]): Study {
	return {
		...study,
		chapters: study.chapters.filter(({ id }) => !deletedIds.includes(id)),
		deletedIds
	};
}
