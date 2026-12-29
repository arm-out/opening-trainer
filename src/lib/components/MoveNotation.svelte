<script lang="ts">
	interface Props {
		moveText: string;
		analysisUrl: string;
	}

	let { moveText, analysisUrl }: Props = $props();
</script>

<a
	href={analysisUrl}
	target="_blank"
	rel="external noopener"
	title="Analyse on Lichess"
	class="flex h-full w-fit max-w-full items-center gap-2 text-sm text-white/70 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
>
	<!-- Right to left, so that a long line loses its first moves instead of the latest ones. -->
	<span class="truncate [direction:rtl]"><bdi dir="ltr">{moveText}</bdi></span>
	<svg
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.25"
		stroke-linecap="round"
		stroke-linejoin="round"
		class="size-3.5 shrink-0 opacity-60"
		aria-hidden="true"
	>
		<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
	</svg>
</a>
