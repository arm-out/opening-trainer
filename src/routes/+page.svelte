<script lang="ts">
	import { afterNavigate, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Game } from '#lib/chesscom.ts';
	import AnnotationPanel from '#lib/components/AnnotationPanel.svelte';
	import AddStudyDialog from '#lib/components/AddStudyDialog.svelte';
	import Board from '#lib/components/Board.svelte';
	import EngineLines from '#lib/components/EngineLines.svelte';
	import EvaluationBar from '#lib/components/EvaluationBar.svelte';
	import ExplorerMoves from '#lib/components/ExplorerMoves.svelte';
	import ExplorerStatus from '#lib/components/ExplorerStatus.svelte';
	import GamePicker from '#lib/components/GamePicker.svelte';
	import GameStatus from '#lib/components/GameStatus.svelte';
	import GapDetails from '#lib/components/GapDetails.svelte';
	import GapPicker from '#lib/components/GapPicker.svelte';
	import GapStatus from '#lib/components/GapStatus.svelte';
	import KeyMoments from '#lib/components/KeyMoments.svelte';
	import MistakeStatus from '#lib/components/MistakeStatus.svelte';
	import MoveNotation from '#lib/components/MoveNotation.svelte';
	import MoveVerdict from '#lib/components/MoveVerdict.svelte';
	import PatternList from '#lib/components/PatternList.svelte';
	import PatternStatus from '#lib/components/PatternStatus.svelte';
	import PlayerDialog from '#lib/components/PlayerDialog.svelte';
	import PrepVerdict from '#lib/components/PrepVerdict.svelte';
	import PuzzleDetails from '#lib/components/PuzzleDetails.svelte';
	import PuzzlePanel from '#lib/components/PuzzlePanel.svelte';
	import PuzzleStatus from '#lib/components/PuzzleStatus.svelte';
	import RepertoirePicker from '#lib/components/RepertoirePicker.svelte';
	import RetryPanel from '#lib/components/RetryPanel.svelte';
	import ReviewSummary from '#lib/components/ReviewSummary.svelte';
	import SyncDialog from '#lib/components/SyncDialog.svelte';
	import TrainingProgress from '#lib/components/TrainingProgress.svelte';
	import { digests } from '#lib/digests.svelte.ts';
	import { Explorer } from '#lib/explorer.svelte.ts';
	import { mergeMoves, type MoveOption } from '#lib/explorer.ts';
	import { GameReview } from '#lib/game-review.svelte.ts';
	import { GapFinder } from '#lib/gap-finder.svelte.ts';
	import { GapView } from '#lib/gap-view.svelte.ts';
	import type { Gap } from '#lib/gaps.ts';
	import { Library } from '#lib/library.svelte.ts';
	import { lichess } from '#lib/lichess-account.svelte.ts';
	import { MistakeReview } from '#lib/mistake-review.svelte.ts';
	import { mistakes } from '#lib/mistakes.svelte.ts';
	import { parseOpening } from '#lib/opening.ts';
	import type { Found } from '#lib/patterns.ts';
	import { PatternView } from '#lib/pattern-view.svelte.ts';
	import { Practice } from '#lib/practice.svelte.ts';
	import { PuzzleTrainer } from '#lib/puzzle-trainer.svelte.ts';
	import { puzzles } from '#lib/puzzles.svelte.ts';
	import { RecentGames } from '#lib/recent-games.svelte.ts';
	import type { Study } from '#lib/repertoire.ts';
	import { schedule } from '#lib/schedule.svelte.ts';
	import {
		ACCOUNT_KEY,
		deleteProgress,
		DIGESTS_KEY,
		HISTORY_KEY,
		loadProgress,
		MISTAKES_KEY,
		PUZZLES_KEY,
		saveProgress,
		saveSelectedId,
		STUDIES_KEY,
		SYNC_KEY,
		USERNAME_KEY
	} from '#lib/storage.ts';
	import { Sync } from '#lib/sync.svelte.ts';
	import { parseCode } from '#lib/sync-code.ts';
	import { type BoardView, Trainer } from '#lib/trainer.svelte.ts';
	import type { Mode } from '#lib/training.ts';
	import { Chess } from 'chessops/chess';
	import { INITIAL_FEN } from 'chessops/fen';
	import type { SquareName } from 'chessops/types';
	import { untrack } from 'svelte';

	const library = new Library();
	let addingStudy = $state(false);
	const recent = new RecentGames(openPatterns);
	const finder = new GapFinder();
	const sync = new Sync(reload);
	let showsSync = $state(false);
	let invite = $state('');
	$effect(() => untrack(() => sync.watch()));
	// Starts only once, whatever it looks at.
	$effect(() => untrack(() => recent.watch(() => !finder.loading)));
	const patterns = new PatternView(
		() => recent.games,
		() => recent.username,
		() => library.studies.flatMap(({ chapters }) => chapters)
	);

	$effect(() => {
		if (library.selectedId) saveSelectedId(library.selectedId);
	});

	const opening = $derived(library.selected && parseOpening(library.selected.pgn));

	const chapterId = $derived(library.selected?.id);

	// Merged when it's first needed, and again if the studies change.
	const moveTree = $derived(mergeMoves(library.studies.flatMap(({ chapters }) => chapters)));
	// Takes the place of the trainer while it's set.
	let detour = $state.raw<
		Explorer | GameReview | GapView | MistakeReview | PatternView | Practice | PuzzleTrainer
	>();
	/** Where to return to after looking at a gap. */
	let lastExplorer: Explorer | undefined;
	const explorer = $derived(detour instanceof Explorer ? detour : undefined);
	const gameReview = $derived(detour instanceof GameReview ? detour : undefined);
	const gapView = $derived(detour instanceof GapView ? detour : undefined);
	const practice = $derived(detour instanceof Practice ? detour : undefined);
	const mistakeReview = $derived(detour instanceof MistakeReview ? detour : undefined);
	const puzzleTrainer = $derived(detour instanceof PuzzleTrainer ? detour : undefined);
	const showsPatterns = $derived(detour === patterns);
	// The numbers go up while games are still coming in.
	const gap = $derived(finder.gaps.find(({ id }) => id === gapView?.gap.id) ?? gapView?.gap);

	// Setting this again starts over with what needs playing by then.
	let session = $state.raw<{ mode: Mode }>({ mode: 'study' });
	const trainer = $derived.by(() => {
		const { mode } = session;
		if (detour || finder.open || !opening || !chapterId) return undefined;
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

	$effect(() => {
		const current = gameReview;
		return () => current?.stop();
	});

	$effect(() => {
		const current = practice;
		return () => current?.stop();
	});

	$effect(() => {
		const current = mistakeReview;
		return () => current?.stop();
	});

	$effect(() => {
		const current = puzzleTrainer;
		return () => current?.stop();
	});

	const dueMistakes = $derived(mistakes.pick(recent.username));

	// Games that were reviewed before this kept as much about them.
	$effect(() => {
		if (recent.games.length > 0) return untrack(() => patterns.bulk.catchUp());
	});

	// Reviewing all games only goes on while there's no game that needs the engine.
	const isIdle = $derived(recent.games.length > 0 && (showsPatterns || practice !== undefined));
	$effect(() => {
		if (!isIdle) return;
		untrack(() => patterns.bulk.resume());
		return () => patterns.bulk.pause();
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
		gameReview?.waiting ||
			practice?.waiting ||
			mistakeReview?.waiting ||
			puzzleTrainer?.waiting ||
			trainer?.phase === 'line-end' ||
			(session.mode === 'review' && trainer?.phase === 'finished' && nextToReview !== undefined)
	);

	/** Shows what another tab or device changed. */
	function reload() {
		library.reload();
		schedule.reload();
		mistakes.reload();
		digests.reload();
		puzzles.reload();
		recent.reload();
		if (finder.open) showGaps();
		// What was already reviewed elsewhere doesn't need playing again.
		if (trainer && !trainer.touched && session.mode !== 'drill') session = { ...session };
	}

	/** Opens the link from another device. */
	function acceptInvite() {
		const code = parseCode(location.hash);
		if (!code) return;
		invite = code;
		showsSync = true;
		// The code shouldn't stay in the address bar or the history.
		void replaceState(resolve('/'), {});
	}

	/** Takes the user back from logging in to Lichess. */
	function acceptLogin() {
		const query = new URLSearchParams(location.search);
		if (!query.has('state')) return;
		void replaceState(resolve('/'), {});
		void lichess.finishLogin(query).then((isLogin) => {
			if (isLogin) showPuzzles();
		});
	}
	afterNavigate(() => {
		acceptInvite();
		acceptLogin();
	});

	function startReview() {
		if (!nextToReview) return;
		library.selectedId = nextToReview.id;
		switchTo('review');
	}

	function reviewMistakes() {
		switchTo(session.mode);
		detour = new MistakeReview(dueMistakes.due, () => switchTo(session.mode));
	}

	function showPuzzles() {
		switchTo(session.mode);
		detour = new PuzzleTrainer(() => ({
			digests: digests.of(recent.username).map(([, digest]) => digest),
			games: recent.games,
			chapters: library.studies.flatMap(({ chapters }) => chapters)
		}));
	}

	function toggleExplorer() {
		if (finder.open) {
			switchTo(session.mode);
			return;
		}
		recent.close();
		recent.cancel();
		lastExplorer = undefined;
		showExplorer();
		showGaps();
	}

	/** Starts where the selected chapter does, which is almost always the usual position. */
	function showExplorer() {
		detour = lastExplorer ??= new Explorer(
			() => moveTree,
			opening ?? { start: Chess.default(), side: 'white' }
		);
	}

	/** Lists them next to the explorer. */
	function showGaps() {
		finder.show(recent.username, library.studies);
	}

	function openGame(game: Game) {
		const review = new GameReview(
			game,
			library.studies.flatMap(({ chapters }) => chapters)
		);
		schedule.recordMisses(review.forgotten, game.endedAt);
		detour = review;
		return review;
	}

	function openPatterns() {
		patterns.tab = 'patterns';
		detour = patterns;
	}

	function practise(name: string, moments: Found[]) {
		const practice = new Practice(name, moments, recent.games, () => (detour = patterns));
		if (practice.retry.total > 0) detour = practice;
	}

	function showGames() {
		if (finder.open || puzzleTrainer) switchTo(session.mode);
		recent.show();
	}

	function switchTo(mode: Mode) {
		recent.close();
		finder.close();
		detour = undefined;
		session = { mode };
	}

	function restart() {
		if (session.mode === 'drill' && chapterId) deleteProgress(chapterId);
		else if (opening) schedule.forget(opening);
		switchTo(session.mode);
	}

	function advance() {
		if (gameReview) gameReview.advance();
		else if (practice) practice.advance();
		else if (mistakeReview) mistakeReview.advance();
		else if (puzzleTrainer) puzzleTrainer.advance();
		else if (trainer?.phase === 'finished') startReview();
		else trainer?.nextLine();
	}

	function handleFocus() {
		const newDay = schedule.refresh();
		if (newDay && trainer?.phase === 'finished') session = { ...session };
	}

	const player = $derived(detour ?? trainer);
	// A game is analysed here, so it doesn't need the link to Lichess.
	const line = $derived(explorer ?? gapView ?? trainer);

	const emptyBoard: BoardView = {
		fen: INITIAL_FEN,
		orientation: 'white',
		turn: 'white',
		check: false,
		shapes: []
	};

	const annotations = $derived(player?.annotations ?? []);

	function handleKeydown(event: KeyboardEvent) {
		if (addingStudy || showsSync || recent.asking) return;
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') browse(event);
		else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') jump(event);
		else if (event.key === ' ' && !event.repeat) continueTraining(event);
	}

	const hasModifier = ({ altKey, ctrlKey, metaKey, shiftKey }: KeyboardEvent) =>
		altKey || ctrlKey || metaKey || shiftKey;

	function jump(event: KeyboardEvent) {
		if (!gameReview || hasModifier(event)) return;
		// Otherwise the keys scroll, as usual.
		if (gameReview.jump(event.key === 'ArrowUp' ? -1 : 1)) event.preventDefault();
	}

	function browse(event: KeyboardEvent) {
		// With a modifier these are browser shortcuts, like Cmd+Left to go back a page.
		if (!player || hasModifier(event)) return;
		event.preventDefault();
		player.browse(event.key === 'ArrowLeft' ? -1 : 1);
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
		// Moves can be tried on the board.
		if ((gameReview || practice || mistakeReview || puzzleTrainer) && target.closest('.cg-wrap'))
			return;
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
		if (key === MISTAKES_KEY || key === null) mistakes.reload();
		if (key === DIGESTS_KEY || key === null) digests.reload();
		if (key === PUZZLES_KEY || key === null) puzzles.reload();
		if (key === ACCOUNT_KEY || key === null) lichess.reload();
		if (key === USERNAME_KEY || key === null) recent.reload();
		if (key === SYNC_KEY || key === null) sync.reload();
	}}
	onfocus={handleFocus}
	onhashchange={acceptInvite}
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
		{#if recent.open}
			<GamePicker
				{recent}
				selected={gameReview?.game}
				{showsPatterns}
				onselect={openGame}
				onpatterns={() => (detour = patterns)}
				onexplore={toggleExplorer}
				onpuzzles={showPuzzles}
				onclose={() => switchTo(session.mode)}
			/>
		{:else if finder.open}
			<GapPicker
				{finder}
				username={recent.username}
				selected={gap}
				onselect={(gap: Gap) => (detour = new GapView(gap))}
				onplayer={() =>
					recent.ask(() => {
						if (gapView) showExplorer();
						showGaps();
					})}
				onpuzzles={showPuzzles}
				onreview={showGames}
				onclose={() => switchTo(session.mode)}
			/>
		{:else if puzzleTrainer}
			<PuzzlePanel
				player={recent.username}
				onexplore={toggleExplorer}
				onreview={showGames}
				onclose={() => switchTo(session.mode)}
			/>
		{:else}
			<RepertoirePicker
				studies={library.studies}
				bind:selectedId={
					() => library.selectedId,
					(id) => {
						library.selectedId = id;
						switchTo(session.mode === 'drill' ? 'drill' : 'study');
					}
				}
				reviewing={session.mode === 'review' && !detour}
				mistakes={dueMistakes}
				reviewingMistakes={mistakeReview !== undefined}
				updating={library.updating}
				syncing={sync.error ? 'failed' : sync.code ? 'on' : 'off'}
				error={[library.error, schedule.error, mistakes.error].filter(Boolean).join(' ')}
				onreview={startReview}
				onmistakes={reviewMistakes}
				onexplore={toggleExplorer}
				onpuzzles={showPuzzles}
				ongames={showGames}
				onadd={() => (addingStudy = true)}
				onupdate={() => library.update()}
				onsync={() => {
					invite = '';
					showsSync = true;
				}}
				ondelete={(ids: string[]) => library.deleteChapters(ids)}
			/>
		{/if}
	</div>
	<div>
		<div class="mb-2 h-5">
			{#if line?.moveText}
				<MoveNotation moveText={line.moveText} analysisUrl={line.analysisUrl} />
			{/if}
		</div>
		<div class="relative">
			<Board
				view={player?.view ?? emptyBoard}
				onmove={(from: SquareName, to: SquareName) => (detour ?? trainer)?.play(from, to)}
			/>
			{#if gameReview}
				{#key gameReview}
					<EvaluationBar review={gameReview} />
				{/key}
			{/if}
		</div>
		<div class="mt-3 min-h-15">
			{#if explorer}
				<ExplorerStatus {explorer} ondone={() => switchTo(session.mode)} />
			{:else if gameReview}
				<GameStatus review={gameReview} ondone={() => switchTo(session.mode)} />
			{:else if showsPatterns || practice}
				<PatternStatus
					{practice}
					onback={() => (detour = patterns)}
					ondone={() => switchTo(session.mode)}
				/>
			{:else if mistakeReview}
				<MistakeStatus review={mistakeReview} ondone={() => switchTo(session.mode)} />
			{:else if puzzleTrainer}
				<PuzzleStatus trainer={puzzleTrainer} ondone={() => switchTo(session.mode)} />
			{:else if gapView}
				<GapStatus view={gapView} ondone={showExplorer} />
			{:else if trainer && opening && opening.lines.length > 0}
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
	{#if annotations.length > 0 || gameReview || gapView || showsPatterns || practice || mistakeReview?.retry || puzzleTrainer?.puzzle || (explorer && explorer.options.length > 0)}
		<div
			class="flex flex-col gap-4 lg:mt-7 lg:max-h-(--board-size) lg:w-full lg:max-w-72 lg:overflow-y-auto"
		>
			{#if gameReview?.retry}
				<RetryPanel retry={gameReview.retry} />
			{:else if gameReview}
				{#if gameReview.started}
					<EngineLines analysis={gameReview} />
				{:else}
					<ReviewSummary review={gameReview} />
				{/if}
				<KeyMoments review={gameReview} />
				<PrepVerdict review={gameReview} />
				{#if gameReview.started && gameReview.atEnd && !gameReview.trying}
					<ReviewSummary review={gameReview} />
				{/if}
				<MoveVerdict review={gameReview} />
			{/if}
			{#if practice}
				<RetryPanel retry={practice.retry} title={practice.name} />
			{/if}
			{#if mistakeReview?.retry}
				<RetryPanel retry={mistakeReview.retry} title="Mistake review" />
			{/if}
			{#if puzzleTrainer?.puzzle}
				<PuzzleDetails trainer={puzzleTrainer} />
			{/if}
			{#if showsPatterns}
				<PatternList
					{patterns}
					onopen={(game: Game, ply: number) => openGame(game).goTo(ply)}
					onpractise={practise}
				/>
			{/if}
			{#if gapView && gap}
				{#if gapView.started}
					<EngineLines analysis={gapView} />
				{/if}
				<GapDetails {gap} />
			{/if}
			{#if explorer && explorer.options.length > 0}
				<ExplorerMoves
					options={explorer.options}
					onchoose={(option: MoveOption) => explorer?.choose(option)}
				/>
			{/if}
			{#if annotations.length > 0}
				<AnnotationPanel {annotations} />
			{/if}
		</div>
	{/if}
</main>

<PlayerDialog {recent} />

<SyncDialog bind:open={showsSync} {sync} {invite} />

<AddStudyDialog
	bind:open={addingStudy}
	onadd={(study: Study) => {
		library.add(study);
		switchTo(session.mode === 'drill' ? 'drill' : 'study');
	}}
/>
