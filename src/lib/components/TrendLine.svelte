<script lang="ts">
	import type { Trend } from '#lib/progress.ts';

	let { trend, label }: { trend: Trend; label: string } = $props();

	const { points, format, range } = $derived(trend);

	const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
	let width = $state(0);
	let hovered = $state<number>();

	const scale = $derived.by(() => {
		const values = points.map(({ value }) => value);
		const low = Math.min(...values);
		const high = Math.max(...values);
		const size = Math.max(high - low, range);
		return { size, bottom: (low + high - size) / 2 };
	});
	/** In percent of the width and height. */
	const marks = $derived(
		points.map(({ value }, index) => ({
			x: (index / (points.length - 1)) * 100,
			y: 100 - ((value - scale.bottom) / scale.size) * 100
		}))
	);
	const shown = $derived(hovered === undefined ? undefined : points.at(hovered));
	const mark = $derived(marks.at(hovered ?? -1));

	function handlePointermove({ currentTarget, clientX }: PointerEvent) {
		const { left } = (currentTarget as HTMLElement).getBoundingClientRect();
		const index = Math.round(((clientX - left) / width) * (points.length - 1));
		hovered = Math.min(Math.max(index, 0), points.length - 1);
	}
</script>

{#if points.length > 1 && mark}
	<div
		role="img"
		aria-label={label}
		class="relative my-1 h-10"
		bind:clientWidth={width}
		onpointermove={handlePointermove}
		onpointerleave={() => (hovered = undefined)}
	>
		<svg
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
			class="absolute inset-0 size-full overflow-visible"
			aria-hidden="true"
		>
			<polyline
				points={marks.map(({ x, y }) => `${x},${y}`).join(' ')}
				fill="none"
				stroke-width="2"
				stroke-linejoin="round"
				stroke-linecap="round"
				vector-effect="non-scaling-stroke"
				class="stroke-violet-500"
			/>
		</svg>
		{#if shown}
			<span class="absolute inset-y-0 w-px bg-white/25" style:left={`${mark.x}%`}></span>
			<span
				class={[
					'pointer-events-none absolute bottom-full z-10 border-[0.5px] border-white/25 bg-[#0a001d] px-2 py-1 text-xs whitespace-nowrap text-white',
					mark.x > 50 ? '-translate-x-full' : ''
				]}
				style:left={`${mark.x}%`}
			>
				{format(shown.value)}
				<span class="text-white/50">by {date.format(shown.endedAt)}</span>
			</span>
		{/if}
		<span
			class="absolute size-2 -translate-1/2 rounded-full bg-violet-500 ring-2 ring-[#0a001d]"
			style:left={`${mark.x}%`}
			style:top={`${mark.y}%`}
		></span>
	</div>
{/if}
