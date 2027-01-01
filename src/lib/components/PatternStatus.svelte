<script lang="ts">
	import RetryStatus from '#lib/components/RetryStatus.svelte';
	import type { Practice } from '#lib/practice.svelte.ts';

	interface Props {
		practice: Practice | undefined;
		onback: () => void;
		ondone: () => void;
	}

	let { practice, onback, ondone }: Props = $props();

	const buttonClass =
		'cursor-pointer text-white/70 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

<div class="flex min-h-5 flex-wrap items-center gap-x-3 text-xs text-white/50">
	{#if practice}
		<RetryStatus retry={practice.retry} origin="your patterns" {onback} />
	{:else}
		<span class="mr-auto">Choose a pattern to see where it happened</span>
	{/if}
	<button type="button" class={buttonClass} onclick={ondone}>Done</button>
</div>
