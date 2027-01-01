<script lang="ts">
	import PromptDialog from '#lib/components/PromptDialog.svelte';
	import { fetchStudy, parseStudyId, StudyImportError } from '#lib/lichess.ts';
	import type { Study } from '#lib/repertoire.ts';

	interface Props {
		open: boolean;
		onadd: (study: Study) => void;
	}

	let { open = $bindable(), onadd }: Props = $props();

	async function submit(link: string, signal: AbortSignal) {
		const id = parseStudyId(link);
		if (!id) return 'Enter a Lichess study link, like lichess.org/study/abcd1234.';
		try {
			const study = await fetchStudy(id, signal);
			if (!signal.aborted) onadd(study);
		} catch (cause) {
			if (!(cause instanceof StudyImportError)) throw cause;
			return cause.message;
		}
	}
</script>

<PromptDialog
	bind:open
	heading="Add Lichess study"
	label="Study link"
	placeholder="https://lichess.org/study/…"
	inputmode="url"
	action="Add"
	busy="Adding…"
	onsubmit={submit}
/>
