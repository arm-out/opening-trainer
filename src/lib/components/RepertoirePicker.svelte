<script lang="ts">
	import SidebarTools from '#lib/components/SidebarTools.svelte';
	import type { pickCards } from '#lib/mistakes.ts';
	import { parseOpening } from '#lib/opening.ts';
	import type { Study } from '#lib/repertoire.ts';
	import { inDays, schedule } from '#lib/schedule.svelte.ts';

	interface Props {
		studies: Study[];
		selectedId: string | undefined;
		reviewing: boolean;
		/** What there is to review from the user's games. */
		mistakes: ReturnType<typeof pickCards>;
		reviewingMistakes: boolean;
		exploring: boolean;
		updating: boolean;
		syncing: 'off' | 'on' | 'failed';
		error: string;
		onreview: () => void;
		onmistakes: () => void;
		onexplore: () => void;
		ongames: () => void;
		ongaps: () => void;
		onadd: () => void;
		onupdate: () => void;
		onsync: () => void;
		ondelete: (chapterIds: string[]) => void;
	}

	interface Review {
		name: string;
		/** What there is to review, for one of them. */
		noun: string;
		due: number;
		/** How many more there are on the days after. */
		later?: number;
		daysUntilDue: number | undefined;
		active: boolean;
		onstart: () => void;
	}

	let {
		studies,
		selectedId = $bindable(),
		reviewing,
		mistakes,
		reviewingMistakes,
		exploring,
		updating,
		syncing,
		error,
		onreview,
		onmistakes,
		onexplore,
		ongames,
		ongaps,
		onadd,
		onupdate,
		onsync,
		ondelete
	}: Props = $props();

	let list = $state<HTMLElement>();
	let deleteButton: HTMLButtonElement;
	let deleting = $state(false);
	let markedIds = $state<string[]>([]);

	const groups = $derived(
		studies.map(({ id, name, chapters }) => ({
			id,
			name,
			chapters: chapters.map((chapter) => {
				const opening = parseOpening(chapter.pgn);
				return {
					...chapter,
					opening,
					due: opening ? schedule.dueCount(opening) : 0,
					new: opening ? schedule.newCount(opening) : 0
				};
			})
		}))
	);
	const chapters = $derived(groups.flatMap((group) => group.chapters));
	const openings = $derived(chapters.flatMap(({ opening }) => opening ?? []));
	const due = $derived(schedule.dueCount(...openings));
	const daysUntilDue = $derived(schedule.daysUntilDue(...openings));

	const syncTitle = $derived(
		{ off: 'Sync devices', on: 'Sync devices (on)', failed: "Sync devices (didn't work)" }[syncing]
	);

	const count = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? '' : 's'}`;

	// An update can drop chapters that were marked, so only count the ones still listed.
	const marked = $derived(chapters.filter(({ id }) => markedIds.includes(id)));

	function stopDeleting() {
		deleting = false;
		markedIds = [];
	}

	function deleteMarked() {
		ondelete(marked.map(({ id }) => id));
		stopDeleting();
		deleteButton.focus();
	}

	// A newly added study can land below the fold, so bring its selected chapter into view.
	$effect(() => {
		if (selectedId)
			list?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
	});
</script>

{#snippet review({ name, noun, due, later = 0, daysUntilDue, active, onstart }: Review)}
	{#if daysUntilDue !== undefined}
		{const title = $derived(
			due > 0
				? `${count(due, noun)} to review${later > 0 ? `, ${later} more on the days after` : ''}`
				: `Next review ${inDays(daysUntilDue)}`
		)}
		<button
			type="button"
			aria-pressed={active}
			aria-disabled={due === 0 || active}
			{title}
			class="flex min-w-0 flex-1 cursor-pointer items-baseline justify-between gap-2 px-3 py-3 whitespace-nowrap hover:bg-white/5 hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60 aria-disabled:cursor-default aria-pressed:bg-white/5 aria-pressed:text-white"
			onclick={() => {
				if (due === 0 || active) return;
				stopDeleting();
				onstart();
			}}
		>
			{name}
			<span class={['tabular-nums', due > 0 ? 'text-amber-200' : 'text-white/40']}>
				{due > 0 ? due : inDays(daysUntilDue).replace('in ', '')}
			</span>
		</button>
	{/if}
{/snippet}

<section
	aria-labelledby="repertoire-heading"
	class="flex h-full min-h-48 flex-col border-[0.5px] border-white/25 text-white/70"
>
	<header class="flex items-center justify-between border-b-[0.5px] border-white/25 py-2 pr-2 pl-3">
		<h2 id="repertoire-heading" class="mr-auto text-sm">Repertoire</h2>
		<button
			type="button"
			aria-label={syncTitle}
			title={syncTitle}
			class={[
				'grid size-8 cursor-pointer place-items-center hover:text-white focus-visible:outline-1 focus-visible:outline-white/60',
				syncing === 'failed' ? 'text-red-300' : 'text-white/50'
			]}
			onclick={onsync}
		>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.25"
				stroke-linecap="round"
				stroke-linejoin="round"
				class="size-4.5"
				aria-hidden="true"
			>
				<path d="M7 19a5 5 0 0 1-.7-9.95 6 6 0 0 1 11.6 1.5A4.25 4.25 0 0 1 17.5 19Z" />
				{#if syncing === 'on'}
					<path d="m9.25 13.75 2 2 3.5-3.75" />
				{/if}
			</svg>
		</button>
		<button
			type="button"
			aria-label="Update from Lichess"
			title="Update from Lichess"
			aria-busy={updating}
			disabled={updating || chapters.length === 0}
			class="grid size-8 cursor-pointer place-items-center text-white/50 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60 disabled:pointer-events-none disabled:not-aria-busy:opacity-40"
			onclick={onupdate}
		>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.25"
				stroke-linecap="round"
				stroke-linejoin="round"
				class={['size-4', updating && 'animate-spin']}
				aria-hidden="true"
			>
				<path
					d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5"
				/>
			</svg>
		</button>
		<button
			bind:this={deleteButton}
			type="button"
			aria-label="Delete repertoires"
			title="Delete repertoires"
			aria-pressed={deleting}
			disabled={chapters.length === 0}
			class="grid size-8 cursor-pointer place-items-center text-white/50 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60 disabled:pointer-events-none disabled:opacity-40 aria-pressed:text-red-300"
			onclick={() => (deleting ? stopDeleting() : (deleting = true))}
		>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.25"
				stroke-linecap="round"
				stroke-linejoin="round"
				class="size-4"
				aria-hidden="true"
			>
				<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
			</svg>
		</button>
		<button
			type="button"
			aria-label="Add repertoire"
			title="Add repertoire"
			class="grid size-8 cursor-pointer place-items-center text-white/50 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
			onclick={() => {
				stopDeleting();
				onadd();
			}}
		>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1"
				stroke-linecap="round"
				class="size-5"
				aria-hidden="true"
			>
				<path d="M12 5v14M5 12h14" />
			</svg>
		</button>
	</header>

	<p
		role="alert"
		class="border-b-[0.5px] border-white/25 px-3 py-2 text-xs text-red-300 empty:hidden"
	>
		{error}
	</p>

	<div
		role="group"
		aria-label="Reviews"
		class="flex shrink-0 divide-x-[0.5px] divide-white/25 border-b-[0.5px] border-white/25 text-xs not-has-[button]:hidden"
	>
		{@render review({
			name: 'Openings',
			noun: 'move',
			due,
			daysUntilDue,
			active: reviewing,
			onstart: onreview
		})}
		{@render review({
			name: 'Mistakes',
			noun: 'mistake',
			due: mistakes.due.length,
			later: mistakes.later,
			daysUntilDue: mistakes.daysUntilDue,
			active: reviewingMistakes,
			onstart: onmistakes
		})}
	</div>

	{#if chapters.length === 0}
		<p class="p-3 text-sm text-white/50">No repertoires yet.</p>
	{:else}
		<div bind:this={list} class="min-h-0 flex-1 overflow-y-auto pb-2">
			{#each groups as group (group.id)}
				<h3 class="truncate px-3 pt-3 pb-1 text-xs text-white/40" title={group.name}>
					{group.name}
				</h3>
				<ul>
					{#each group.chapters as chapter (chapter.id)}
						<li title={chapter.name}>
							{#if deleting}
								<label
									class="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:text-white has-checked:bg-white/5 has-checked:text-red-300 has-focus-visible:outline-1 has-focus-visible:-outline-offset-1 has-focus-visible:outline-white/60"
								>
									<input
										type="checkbox"
										value={chapter.id}
										bind:group={markedIds}
										class="size-3.5 shrink-0 cursor-pointer appearance-none border-[0.5px] border-white/50 outline-none checked:border-red-300 checked:bg-red-300"
									/>
									<span class="truncate">{chapter.name}</span>
								</label>
							{:else}
								<button
									type="button"
									aria-pressed={!exploring && !reviewingMistakes && chapter.id === selectedId}
									class="flex w-full cursor-pointer scroll-mb-12 items-baseline gap-3 px-3 py-2 text-left text-sm hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60 aria-pressed:bg-white/5 aria-pressed:text-white"
									onclick={() => (selectedId = chapter.id)}
								>
									<span class="flex-1 truncate">{chapter.name}</span>
									{#if chapter.due > 0}
										<span
											class="text-xs text-amber-200 tabular-nums"
											title={`${count(chapter.due, 'move')} to review`}
										>
											{chapter.due} due
										</span>
									{/if}
									{#if chapter.new > 0}
										<span
											class="text-xs text-white/40 tabular-nums"
											title={`${count(chapter.new, 'move')} not played yet`}
										>
											{chapter.new} new
										</span>
									{/if}
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/each}
		</div>

		{#if deleting}
			<!-- Sticky so it stays reachable on phones, where the list runs past the screen. -->
			<footer
				class="sticky bottom-0 flex items-center justify-end gap-2 border-t-[0.5px] border-white/25 bg-[#0a001d] p-2 text-sm"
			>
				<button
					type="button"
					class="cursor-pointer px-3 py-1.5 text-white/50 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
					onclick={stopDeleting}
				>
					Cancel
				</button>
				<button
					type="button"
					disabled={marked.length === 0}
					class="cursor-pointer border-[0.5px] border-white/25 px-3 py-1.5 text-red-300 hover:border-red-300/60 focus-visible:outline-1 focus-visible:outline-white/60 disabled:pointer-events-none disabled:opacity-40"
					onclick={deleteMarked}
				>
					Delete{marked.length > 0 ? ` (${marked.length})` : ''}
				</button>
			</footer>
		{:else}
			<SidebarTools
				current={exploring ? 'explore' : undefined}
				{onexplore}
				onreview={ongames}
				{ongaps}
			/>
		{/if}
	{/if}
</section>
