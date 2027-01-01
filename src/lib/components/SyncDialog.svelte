<script lang="ts">
	import type { Sync } from '#lib/sync.svelte.ts';
	import { toLink } from '#lib/sync-code.ts';
	import { encode } from 'uqr';

	interface Props {
		open: boolean;
		sync: Sync;
		/** The code of another device that this one was invited with. */
		invite: string;
	}

	let { open = $bindable(), sync, invite }: Props = $props();

	const id = $props.id();
	let dialog: HTMLDialogElement;
	let input = $state('');
	let error = $state('');
	let busy = $state<'start' | 'join'>();
	let copied = $state(false);

	const invited = $derived(invite !== '' && invite !== sync.code);
	const link = $derived(sync.code && toLink(location.origin, sync.code));
	const qr = $derived(link ? encode(link, { border: 3 }) : undefined);
	const qrPath = $derived(
		qr?.data
			.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
			.join('') ?? ''
	);
	const status = $derived.by(() => {
		if (sync.running) return 'Syncing…';
		if (!sync.syncedAt) return '';
		const time = new Date(sync.syncedAt);
		return `Synced at ${time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
	});

	$effect(() => {
		if (!open) return;
		input = '';
		error = '';
		copied = false;
		dialog.showModal();
		return () => dialog.close();
	});

	function handleClose() {
		// The event can arrive after the dialog was opened again.
		if (!dialog.open) open = false;
	}

	async function run(name: 'start' | 'join', action: () => Promise<string | undefined>) {
		if (busy) return;
		busy = name;
		error = '';
		try {
			error = (await action()) ?? '';
		} finally {
			busy = undefined;
		}
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(link);
			copied = true;
		} catch {
			error = "Couldn't copy the link. Scan the code instead.";
		}
	}
</script>

{#snippet button(label: string, onclick: () => void, disabled = false)}
	<button
		type="button"
		{disabled}
		class="cursor-pointer border-[0.5px] border-white/25 px-3 py-1.5 hover:border-white/60 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60 disabled:pointer-events-none disabled:opacity-50"
		{onclick}
	>
		{label}
	</button>
{/snippet}

{#snippet quietButton(label: string, onclick: () => void)}
	<button
		type="button"
		class="cursor-pointer px-3 py-1.5 text-white/50 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
		{onclick}
	>
		{label}
	</button>
{/snippet}

<dialog
	bind:this={dialog}
	closedby="any"
	aria-labelledby={`${id}-heading`}
	class="m-auto w-[min(26rem,100vw-2rem)] border-[0.5px] border-white/25 bg-[#0a001d] text-sm text-white/70 backdrop:bg-black/60"
	onclose={handleClose}
>
	<div class="flex flex-col gap-4 p-4">
		<div class="flex items-baseline justify-between gap-4">
			<h2 id={`${id}-heading`}>{invited ? 'Link this device' : 'Sync devices'}</h2>
			{#if qr && !invited}
				<span class="text-xs text-white/40">{status}</span>
			{/if}
		</div>

		{#if invited}
			<p class="text-white/50">
				Combines what's on this device with your other one, and keeps them the same from now on.
				Only do this if the link is yours.
			</p>
		{:else if qr}
			<p class="text-white/50">Scan this with your other device, or open the link there.</p>
			<svg
				viewBox={`0 0 ${qr.size} ${qr.size}`}
				shape-rendering="crispEdges"
				role="img"
				aria-label="QR code of the link"
				class="w-48 self-center bg-white text-black"
			>
				<path d={qrPath} fill="currentColor" />
			</svg>
			<p class="text-xs text-white/40">
				Keep the link private: whoever has it can read and change your data.
			</p>
		{:else}
			<p class="text-white/50">
				Keeps your repertoire, reviews and mistakes the same on all your devices. They're encrypted
				before they leave this one.
			</p>
			<form
				id={`${id}-join`}
				class="flex flex-col gap-2"
				novalidate
				onsubmit={(event) => {
					event.preventDefault();
					void run('join', () => sync.join(input));
				}}
			>
				<label for={`${id}-field`} class="text-white/50">Already syncing another device?</label>
				<div class="flex gap-2">
					<input
						id={`${id}-field`}
						type="text"
						inputmode="url"
						autocomplete="off"
						autocapitalize="off"
						spellcheck="false"
						placeholder="Paste its link"
						bind:value={input}
						readonly={busy !== undefined}
						aria-invalid={error !== ''}
						aria-describedby={`${id}-error`}
						class="min-w-0 flex-1 border-[0.5px] border-white/25 bg-transparent px-3 py-2 text-white outline-none placeholder:text-white/30 focus:border-white/60"
					/>
					<button
						type="submit"
						disabled={busy !== undefined || input.trim() === ''}
						class="cursor-pointer border-[0.5px] border-white/25 px-3 py-1.5 hover:border-white/60 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60 disabled:pointer-events-none disabled:opacity-50"
					>
						{busy === 'join' ? 'Linking…' : 'Link'}
					</button>
				</div>
			</form>
		{/if}

		<p id={`${id}-error`} role="alert" class="text-red-300 empty:hidden">{error || sync.error}</p>

		<div class="flex items-center justify-end gap-2">
			{#if invited}
				{@render quietButton('Cancel', () => (open = false))}
				{@render button(
					busy ? 'Linking…' : 'Link',
					() => void run('join', () => sync.join(invite)),
					busy !== undefined
				)}
			{:else if qr}
				{@render quietButton('Stop syncing', () => sync.leave())}
				{@render button(copied ? 'Copied' : 'Copy link', () => void copy())}
			{:else}
				{@render quietButton('Cancel', () => (open = false))}
				{@render button(
					busy === 'start' ? 'Starting…' : 'Start syncing',
					() => void run('start', () => sync.start()),
					busy !== undefined
				)}
			{/if}
		</div>
	</div>
</dialog>
