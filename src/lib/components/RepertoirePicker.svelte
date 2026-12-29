<script lang="ts">
	import type { Study } from '#lib/repertoire.ts';

	interface Props {
		studies: Study[];
		selectedId: string | undefined;
		onadd: () => void;
	}

	let { studies, selectedId = $bindable(), onadd }: Props = $props();

	let list = $state<HTMLElement>();

	// A newly added study can land below the fold, so bring its selected chapter into view.
	$effect(() => {
		if (selectedId)
			list?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
	});
</script>

<section
	aria-labelledby="repertoire-heading"
	class="flex h-full min-h-48 flex-col border-[0.5px] border-white/25 text-white/70"
>
	<header class="flex items-center justify-between border-b-[0.5px] border-white/25 py-2 pr-2 pl-3">
		<h2 id="repertoire-heading" class="text-sm">Repertoire</h2>
		<button
			type="button"
			aria-label="Add repertoire"
			title="Add repertoire"
			class="grid size-8 cursor-pointer place-items-center text-white/50 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
			onclick={onadd}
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

	{#if studies.length === 0}
		<p class="p-3 text-sm text-white/50">No repertoires yet.</p>
	{:else}
		<div bind:this={list} class="min-h-0 flex-1 overflow-y-auto pb-2">
			{#each studies as study (study.id)}
				<h3 class="truncate px-3 pt-3 pb-1 text-xs text-white/40" title={study.name}>
					{study.name}
				</h3>
				<ul>
					{#each study.chapters as chapter (chapter.id)}
						<li>
							<button
								type="button"
								aria-pressed={chapter.id === selectedId}
								title={chapter.name}
								class="block w-full cursor-pointer truncate px-3 py-2 text-left text-sm hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60 aria-pressed:bg-white/5 aria-pressed:text-white"
								onclick={() => (selectedId = chapter.id)}
							>
								{chapter.name}
							</button>
						</li>
					{/each}
				</ul>
			{/each}
		</div>
	{/if}
</section>
