<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.png';
	import faviconDark from '#lib/assets/favicon-dark.png';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} media="(prefers-color-scheme: light)" />
	<link rel="icon" href={faviconDark} media="(prefers-color-scheme: dark)" />
</svelte:head>

{@render children()}
