<script lang="ts">
	import type { Retry } from '#lib/retry.svelte.ts';

	interface Props {
		retry: Retry;
		/** Where it goes back to. */
		origin: string;
		/** Without it there's no way back before the end. */
		onback?: () => void;
	}

	let { retry, origin, onback }: Props = $props();

	const next = $derived.by(() => {
		if (retry.phase === 'finished') {
			return { hint: `to go back to ${origin}`, label: `Back to ${origin}` };
		}
		if (retry.isLast) return { hint: 'to finish', label: 'Finish' };
		return { hint: 'for the next mistake', label: 'Next mistake' };
	});

	const buttonClass =
		'cursor-pointer text-white/70 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60';
</script>

<span class="mr-auto">
	{#if retry.waiting}
		<button type="button" class={buttonClass} onclick={() => retry.next()}>
			<span class="pointer-coarse:hidden">Press Space {next.hint}</span>
			<span class="hidden pointer-coarse:inline">{next.label}</span>
		</button>
	{:else if retry.phase === 'finished'}
		Checking the next position…
	{:else}
		{retry.game.side === 'white' ? 'White' : 'Black'} to move
	{/if}
</span>
{#if !retry.waiting && retry.phase !== 'finished'}
	<button type="button" class={buttonClass} onclick={() => retry.showAnswer()}>
		Show the answer
	</button>
{/if}
{#if onback && retry.phase !== 'finished'}
	<button type="button" class={buttonClass} onclick={onback}>Back to {origin}</button>
{/if}
