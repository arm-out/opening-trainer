<script lang="ts">
	import AnnotationPanel from '#lib/components/AnnotationPanel.svelte';
	import AddStudyDialog from '#lib/components/AddStudyDialog.svelte';
	import Board from '#lib/components/Board.svelte';
	import RepertoirePicker from '#lib/components/RepertoirePicker.svelte';
	import TrainingProgress from '#lib/components/TrainingProgress.svelte';
	import { Library } from '#lib/library.svelte.ts';
	import { parseOpening } from '#lib/opening.ts';
	import type { Study } from '#lib/repertoire.ts';
	import { STUDIES_KEY } from '#lib/storage.ts';
	import { type BoardView, trainerFor } from '#lib/trainer.svelte.ts';
	import { INITIAL_FEN } from 'chessops/fen';
	import type { SquareName } from 'chessops/types';

	const library = new Library();
	let addingStudy = $state(false);

	const opening = $derived(library.selected && parseOpening(library.selected.pgn));
	const trainer = $derived(opening && trainerFor(opening));

	const emptyBoard: BoardView = {
		fen: INITIAL_FEN,
		orientation: 'white',
		turn: 'white',
		check: false,
		shapes: []
	};

	const annotations = $derived(trainer?.annotations ?? []);

	function handleKeydown(event: KeyboardEvent) {
		if (addingStudy) return;
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') browse(event);
		else if (event.key === ' ' && !event.repeat) continueTraining(event);
	}

	function browse(event: KeyboardEvent) {
		// With a modifier these are browser shortcuts, like Cmd+Left to go back a page.
		if (!trainer || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		event.preventDefault();
		trainer.browse(event.key === 'ArrowLeft' ? -1 : 1);
	}

	function continueTraining(event: KeyboardEvent) {
		// Space still ticks the checkboxes used for deleting.
		if (event.target instanceof HTMLInputElement || trainer?.phase !== 'line-end') return;
		event.preventDefault();
		trainer.nextLine();
	}

	// Only set for presses that start at the end of a line, so playing the last move doesn't count.
	let press: { x: number; y: number } | undefined;

	function handlePointerdown({ clientX: x, clientY: y }: PointerEvent) {
		press = trainer?.phase === 'line-end' ? { x, y } : undefined;
	}

	function handleClick({ target, clientX, clientY }: MouseEvent) {
		if (!press || !(target instanceof Element)) return;
		if (target.closest('button, input, label, dialog')) return;
		const selectingText = Math.hypot(clientX - press.x, clientY - press.y) > 8;
		if (!selectingText) trainer?.nextLine();
	}
</script>

<!-- Another tab changed the saved studies. A null key means storage was cleared. -->
<svelte:window
	onkeydown={handleKeydown}
	onpointerdown={handlePointerdown}
	onclick={handleClick}
	onstorage={({ key }) => {
		if (key === STUDIES_KEY || key === null) library.reload();
	}}
/>

<svelte:head>
	<title>Opening Trainer</title>
</svelte:head>

<!-- Equal outer columns keep the board centred with the picker beside it. -->
<main
	class="grid min-h-dvh grid-cols-[var(--board-size)] place-content-center gap-4 p-4 [--board-size:90vmin] lg:grid-cols-[minmax(0,1fr)_var(--board-size)_minmax(0,1fr)] lg:content-center lg:justify-stretch lg:[--board-size:min(100dvh-7rem,100vw-32rem)]"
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
		<Board
			view={trainer?.view ?? emptyBoard}
			onmove={(from: SquareName, to: SquareName) => trainer?.play(from, to)}
		/>
		<div class="mt-3 min-h-8.5">
			{#if trainer && trainer.results.length > 0}
				<TrainingProgress {trainer} />
			{:else if library.selected}
				<p class="text-xs text-white/50">This chapter has no moves to train.</p>
			{/if}
		</div>
	</div>
	{#if annotations.length > 0}
		<div class="lg:w-full lg:max-w-72">
			<AnnotationPanel {annotations} />
		</div>
	{/if}
</main>

<AddStudyDialog bind:open={addingStudy} onadd={(study: Study) => library.add(study)} />
