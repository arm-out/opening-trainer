<script lang="ts">
	interface Props {
		exploring: boolean;
		/** Whether the last games are listed. */
		inGames: boolean;
		onexplore: () => void;
		ongames: () => void;
	}

	let { exploring, inGames, onexplore, ongames }: Props = $props();

	const buttonClass =
		'flex cursor-pointer items-center justify-center gap-2 py-3 whitespace-nowrap text-white/50 hover:bg-white/5 hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60 aria-pressed:bg-white/5 aria-pressed:text-white';
</script>

<!-- Sticky so it stays reachable on phones, where the list runs past the screen. -->
<footer
	class="sticky bottom-0 mt-auto grid grid-cols-2 divide-x-[0.5px] divide-white/25 border-t-[0.5px] border-white/25 bg-[#0a001d] text-xs"
>
	<button
		type="button"
		aria-label="Explore all moves"
		title="Explore all moves"
		aria-pressed={exploring}
		class={buttonClass}
		onclick={onexplore}
	>
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.25"
			stroke-linecap="round"
			stroke-linejoin="round"
			class="size-4 shrink-0"
			aria-hidden="true"
		>
			<circle cx="12" cy="12" r="9" />
			<path d="m15.8 8.2-2 5.6-5.6 2 2-5.6z" />
		</svg>
		Explore
	</button>
	<button
		type="button"
		aria-label="Check my last games"
		title="Check my last games"
		aria-pressed={inGames}
		class={buttonClass}
		onclick={ongames}
	>
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.25"
			stroke-linecap="round"
			stroke-linejoin="round"
			class="size-4 shrink-0"
			aria-hidden="true"
		>
			<circle cx="11" cy="11" r="8" />
			<path d="m21 21-4.3-4.3M8 11l2 2 4-4" />
		</svg>
		Last games
	</button>
</footer>
