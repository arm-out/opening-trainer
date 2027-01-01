<script lang="ts">
	import RetryStatus from '#lib/components/RetryStatus.svelte';
	import type { MistakeReview } from '#lib/mistake-review.svelte.ts';

	let { review, ondone }: { review: MistakeReview; ondone: () => void } = $props();
</script>

<div class="flex min-h-5 flex-wrap items-center gap-x-3 text-xs text-white/50">
	{#if review.retry}
		<RetryStatus retry={review.retry} origin="your openings" />
	{:else}
		<span class="mr-auto">Checking the first position…</span>
	{/if}
	<button
		type="button"
		class="cursor-pointer text-white/70 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
		onclick={ondone}
	>
		{review.retry?.phase === 'finished' ? 'Done' : 'Stop'}
	</button>
</div>
