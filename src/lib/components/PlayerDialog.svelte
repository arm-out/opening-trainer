<script lang="ts">
	import PromptDialog from '#lib/components/PromptDialog.svelte';
	import type { RecentGames } from '#lib/recent-games.svelte.ts';

	let { recent }: { recent: RecentGames } = $props();
</script>

<PromptDialog
	bind:open={recent.asking}
	heading="Your Chess.com games"
	label="Chess.com username"
	placeholder="Username"
	initial={recent.username}
	action="Show games"
	busy="Loading…"
	onsubmit={(input: string, signal: AbortSignal) => recent.changePlayer(input, signal)}
/>
