<script lang="ts">
	import AddStudyDialog from '#lib/components/AddStudyDialog.svelte';
	import Board from '#lib/components/Board.svelte';
	import RepertoirePicker from '#lib/components/RepertoirePicker.svelte';
	import type { Study } from '#lib/repertoire.ts';

	let studies = $state<Study[]>([]);
	let selectedId = $state<string>();
	let addingStudy = $state(false);

	function addStudy(study: Study) {
		// Adding a study that's already listed refreshes its chapters instead of duplicating them.
		const existing = studies.findIndex(({ id }) => id === study.id);
		if (existing === -1) studies.push(study);
		else studies[existing] = study;
		selectedId = study.chapters[0].id;
	}
</script>

<svelte:head>
	<title>Opening Trainer</title>
</svelte:head>

<!-- Equal outer columns keep the board centred with the picker beside it. -->
<main
	class="grid min-h-dvh grid-cols-[var(--board-size)] place-content-center gap-4 p-4 [--board-size:min(90vmin,40rem)] lg:grid-cols-[minmax(0,1fr)_var(--board-size)_minmax(0,1fr)] lg:place-content-stretch lg:items-center lg:[--board-size:min(90vmin,40rem,100vw-32rem)]"
>
	<div class="max-lg:order-last lg:h-(--board-size) lg:w-full lg:max-w-72 lg:justify-self-end">
		<RepertoirePicker {studies} bind:selectedId onadd={() => (addingStudy = true)} />
	</div>
	<div>
		<Board />
	</div>
</main>

<AddStudyDialog bind:open={addingStudy} onadd={addStudy} />
