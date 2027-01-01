<script lang="ts">
	interface Props {
		/** What's open. */
		current: 'explore' | 'review' | 'gaps' | undefined;
		onexplore: () => void;
		onreview: () => void;
		ongaps: () => void;
	}

	let { current, onexplore, onreview, ongaps }: Props = $props();

	const tools = $derived([
		{
			id: 'explore',
			name: 'Explore',
			title: 'Explore all moves',
			icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18m3.8 5.2-2 5.6-5.6 2 2-5.6z',
			onclick: onexplore
		},
		{
			id: 'review',
			name: 'Review',
			title: 'Review my last games',
			icon: 'M11 3a8 8 0 1 0 0 16a8 8 0 1 0 0-16m10 18-4.3-4.3M8 11l2 2 4-4',
			onclick: onreview
		},
		{
			id: 'gaps',
			name: 'Gaps',
			title: 'Find gaps in my repertoire from all my games',
			icon: 'M4 6h16M4 12h11M4 18h6',
			onclick: ongaps
		}
	]);
</script>

<!-- Sticky so it stays reachable on phones, where the list runs past the screen. -->
<footer
	class="sticky bottom-0 mt-auto grid grid-cols-3 divide-x-[0.5px] divide-white/25 border-t-[0.5px] border-white/25 bg-[#0a001d] text-xs"
>
	{#each tools as { id, name, title, icon, onclick } (id)}
		<button
			type="button"
			aria-label={title}
			{title}
			aria-pressed={id === current}
			class="flex cursor-pointer items-center justify-center gap-1.5 py-3 whitespace-nowrap text-white/50 hover:bg-white/5 hover:text-white focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-white/60 aria-pressed:bg-white/5 aria-pressed:text-white"
			{onclick}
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
				<path d={icon} />
			</svg>
			{name}
		</button>
	{/each}
</footer>
