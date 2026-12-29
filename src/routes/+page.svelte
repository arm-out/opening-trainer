<script lang="ts">
	import AddStudyDialog from '#lib/components/AddStudyDialog.svelte';
	import Board from '#lib/components/Board.svelte';
	import RepertoirePicker from '#lib/components/RepertoirePicker.svelte';
	import { Library } from '#lib/library.svelte.ts';
	import type { Study } from '#lib/repertoire.ts';
	import { STUDIES_KEY } from '#lib/storage.ts';

	const library = new Library();
	let addingStudy = $state(false);
</script>

<!-- Another tab changed the saved studies. A null key means storage was cleared. -->
<svelte:window
	onstorage={({ key }) => {
		if (key === STUDIES_KEY || key === null) library.reload();
	}}
/>

<svelte:head>
	<title>Opening Trainer</title>
</svelte:head>

<!-- Equal outer columns keep the board centred with the picker beside it. -->
<main
	class="grid min-h-dvh grid-cols-[var(--board-size)] place-content-center gap-4 p-4 [--board-size:min(90vmin,40rem)] lg:grid-cols-[minmax(0,1fr)_var(--board-size)_minmax(0,1fr)] lg:place-content-stretch lg:items-center lg:[--board-size:min(90vmin,40rem,100vw-32rem)]"
>
	<div class="max-lg:order-last lg:h-(--board-size) lg:w-full lg:max-w-72 lg:justify-self-end">
		<RepertoirePicker
			studies={library.studies}
			bind:selectedId={library.selectedId}
			updating={library.updating}
			error={library.error}
			onadd={() => (addingStudy = true)}
			onupdate={() => library.update()}
			ondelete={(ids: string[]) => library.deleteChapters(ids)}
		/>
	</div>
	<div>
		<Board />
	</div>
</main>

<AddStudyDialog bind:open={addingStudy} onadd={(study: Study) => library.add(study)} />
