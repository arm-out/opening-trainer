<script lang="ts">
	import AnnotationPanel from '#lib/components/AnnotationPanel.svelte';
	import AddStudyDialog from '#lib/components/AddStudyDialog.svelte';
	import Board from '#lib/components/Board.svelte';
	import MoveNotation from '#lib/components/MoveNotation.svelte';
	import RepertoirePicker from '#lib/components/RepertoirePicker.svelte';
	import TrainingProgress from '#lib/components/TrainingProgress.svelte';
	import { Library } from '#lib/library.svelte.ts';
	import { parseOpening } from '#lib/opening.ts';
	import type { Study } from '#lib/repertoire.ts';
	import { schedule } from '#lib/schedule.svelte.ts';
	import {
		deleteProgress,
		HISTORY_KEY,
		loadProgress,
		saveProgress,
		saveSelectedId,
		STUDIES_KEY
	} from '#lib/storage.ts';
	import { type BoardView, Trainer } from '#lib/trainer.svelte.ts';
	import type { Mode } from '#lib/training.ts';
	import { INITIAL_FEN } from 'chessops/fen';
	import type { SquareName } from 'chessops/types';
	import { untrack } from 'svelte';

	const library = new Library();
	let addingStudy = $state(false);

	$effect(() => {
		if (library.selectedId) saveSelectedId(library.selectedId);
	});

	const opening = $derived(library.selected && parseOpening(library.selected.pgn));

	const chapterId = $derived(library.selected?.id);

	// Setting this again starts over with what needs playing by then.
	let session = $state.raw<{ mode: Mode }>({ mode: 'study' });
	const trainer = $derived.by(() => {
		const { mode } = session;
		if (!opening || !chapterId) return undefined;
		// Grading a move changes the schedule, which shouldn't change the lines being played.
		return untrack(() =>
			mode === 'drill'
				? new Trainer(opening, {
						progress: loadProgress(chapterId),
						onprogress: (progress) => saveProgress(chapterId, progress)
					})
				: new Trainer(schedule.toStudy(opening, mode === 'study'))
		);
	});
	$effect(() => {
		const current = trainer;
		return () => current?.stop();
	});

	const nextToReview = $derived(
		library.studies
			.flatMap(({ chapters }) => chapters)
			.find(({ pgn }) => {
				const opening = parseOpening(pgn);
				return opening && schedule.dueCount(opening) > 0;
			})
	);
	const waiting = $derived(
		trainer?.phase === 'line-end' ||
			(session.mode === 'review' && trainer?.phase === 'finished' && nextToReview !== undefined)
	);

	function startReview() {
		if (!nextToReview) return;
		library.selectedId = nextToReview.id;
		switchTo('review');
	}

	function switchTo(mode: Mode) {
		session = { mode };
	}

	function restart() {
		if (session.mode === 'drill' && chapterId) deleteProgress(chapterId);
		else if (opening) schedule.forget(opening);
		switchTo(session.mode);
	}

	function advance() {
		if (trainer?.phase === 'finished') startReview();
		else trainer?.nextLine();
	}

	function handleFocus() {
		const newDay = schedule.refresh();
		if (newDay && trainer?.phase === 'finished') session = { ...session };
	}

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
		if (event.target instanceof HTMLInputElement || !waiting) return;
		event.preventDefault();
		advance();
	}

	// Only set for presses that start at the end of a line, so playing the last move doesn't count.
	let press: { x: number; y: number } | undefined;

	function handlePointerdown({ clientX: x, clientY: y }: PointerEvent) {
		press = waiting ? { x, y } : undefined;
	}

	function handleClick({ target, clientX, clientY }: MouseEvent) {
		if (!press || !(target instanceof Element)) return;
		if (target.closest('a, button, input, label, dialog')) return;
		const selectingText = Math.hypot(clientX - press.x, clientY - press.y) > 8;
		if (!selectingText) advance();
	}
</script>

<!-- Another tab changed what's saved. A null key means storage was cleared. -->
<svelte:window
	onkeydown={handleKeydown}
	onpointerdown={handlePointerdown}
	onclick={handleClick}
	onstorage={({ key }) => {
		if (key === STUDIES_KEY || key === null) library.reload();
		if (key === HISTORY_KEY || key === null) schedule.reload();
	}}
	onfocus={handleFocus}
/>

<svelte:head>
	<title>Opening Trainer</title>
</svelte:head>

<!--
	Equal outer columns keep the board centred. The margins line them up with the board, which has the
	moves above it.
-->
<main
	class="grid min-h-dvh grid-cols-[var(--board-size)] place-content-center gap-4 overflow-x-clip p-4 [--board-size:min(90vmin,900px)] lg:grid-cols-[minmax(0,1fr)_var(--board-size)_minmax(0,1fr)] lg:content-center lg:justify-stretch lg:[--board-size:min(900px,100dvh-8.75rem,100vw-32rem)]"
>
	<div
		class="max-lg:order-last lg:mt-7 lg:h-(--board-size) lg:w-full lg:max-w-72 lg:justify-self-end"
	>
		<RepertoirePicker
			studies={library.studies}
			bind:selectedId={
				() => library.selectedId,
				(id) => {
					library.selectedId = id;
					switchTo(session.mode === 'drill' ? 'drill' : 'study');
				}
			}
			reviewing={session.mode === 'review'}
			updating={library.updating}
			error={[library.error, schedule.error].filter(Boolean).join(' ')}
			onreview={startReview}
			onadd={() => (addingStudy = true)}
			onupdate={() => library.update()}
			ondelete={(ids: string[]) => library.deleteChapters(ids)}
		/>
	</div>
	<div>
		<div class="mb-2 h-5">
			{#if trainer?.moveText}
				<MoveNotation moveText={trainer.moveText} analysisUrl={trainer.analysisUrl} />
			{/if}
		</div>
		<Board
			view={trainer?.view ?? emptyBoard}
			onmove={(from: SquareName, to: SquareName) => trainer?.play(from, to)}
		/>
		<div class="mt-3 min-h-8.5">
			{#if trainer && opening && opening.lines.length > 0}
				{#key trainer}
					<TrainingProgress
						{trainer}
						mode={session.mode}
						name={library.selected?.name ?? ''}
						daysUntilDue={schedule.daysUntilDue(opening)}
						moreToReview={nextToReview !== undefined}
						onadvance={advance}
						onswitch={switchTo}
						onrestart={restart}
					/>
				{/key}
			{:else if library.selected}
				<p class="text-xs text-white/50">This chapter has no moves to train.</p>
			{/if}
		</div>
	</div>
	{#if annotations.length > 0}
		<div class="lg:mt-7 lg:w-full lg:max-w-72">
			<AnnotationPanel {annotations} />
		</div>
	{/if}
</main>

<AddStudyDialog
	bind:open={addingStudy}
	onadd={(study: Study) => {
		library.add(study);
		switchTo(session.mode === 'drill' ? 'drill' : 'study');
	}}
/>
