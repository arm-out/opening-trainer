<script lang="ts">
	import type { Annotation } from '#lib/trainer.svelte.ts';

	let { annotations }: { annotations: Annotation[] } = $props();

	let panel: HTMLElement;

	// The last annotation is about the position on the board, so scroll to that one.
	$effect(() => {
		if (annotations.length === 0) return;
		const last = panel.lastElementChild as HTMLElement;
		panel.scrollTop = last.offsetTop;
	});
</script>

<section
	bind:this={panel}
	aria-label="Annotations"
	aria-live="polite"
	class="relative overflow-y-auto border-[0.5px] border-white/25 text-sm lg:max-h-(--board-size)"
>
	{#each annotations as { label, text }, index (index)}
		<div class="p-3 not-first:pt-0">
			{#if label}
				<h3 class="text-xs text-white/40">{label}</h3>
			{/if}
			<p class="wrap-break-word whitespace-pre-line text-white/70">{text}</p>
		</div>
	{/each}
</section>
