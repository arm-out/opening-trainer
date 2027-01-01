<script lang="ts">
	import type { MoveOption } from '#lib/explorer.ts';

	interface Props {
		options: MoveOption[];
		onchoose: (option: MoveOption) => void;
	}

	let { options, onchoose }: Props = $props();

	const namesOf = ({ chapters }: MoveOption) => chapters.map(({ name }) => name).join(', ');
</script>

<section
	aria-label="Moves in your repertoire"
	class="overflow-y-auto border-[0.5px] border-white/25 text-sm text-white/70"
>
	<ul>
		{#each options as option (option.uci)}
			<li>
				<button
					type="button"
					title={namesOf(option)}
					class="flex w-full cursor-pointer items-baseline gap-3 px-3 py-2 text-left hover:bg-white/5 hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60"
					onclick={() => onchoose(option)}
				>
					<span class="w-12 shrink-0 text-white">{option.move.san}</span>
					<span class="truncate text-xs text-white/40">{namesOf(option)}</span>
				</button>
			</li>
		{/each}
	</ul>
</section>
