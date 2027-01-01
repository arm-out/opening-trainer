<script lang="ts">
	import { describeTime, type MoveTime, PACES } from '#lib/pace.ts';

	/** For mistakes it says what the time may have had to do with it. */
	let { time, mistake = false }: { time: MoveTime; mistake?: boolean } = $props();

	const { comment, meaning } = $derived(PACES[time.pace]);
</script>

<p class="text-xs text-white/40 tabular-nums">
	Took {describeTime(time)}{#if mistake && comment}
		· <span class="text-amber-200" title={meaning}>{comment}</span>
	{/if}
</p>
