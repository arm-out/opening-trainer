<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { untrack } from 'svelte';

	interface Props {
		open: boolean;
		heading: string;
		label: string;
		placeholder: string;
		inputmode?: HTMLInputAttributes['inputmode'];
		/** What the field starts with. */
		initial?: string;
		action: string;
		/** Replaces the action while it's running. */
		busy: string;
		/** Returns an error to show, or nothing to close the dialog. */
		onsubmit: (value: string, signal: AbortSignal) => Promise<string | undefined>;
	}

	let {
		open = $bindable(),
		heading,
		label,
		placeholder,
		inputmode = 'text',
		initial = '',
		action,
		busy,
		onsubmit
	}: Props = $props();

	const id = $props.id();
	let dialog: HTMLDialogElement;
	let value = $state('');
	let error = $state('');
	let request = $state.raw<AbortController>();

	$effect(() => {
		if (!open) return;
		value = untrack(() => initial);
		error = '';
		dialog.showModal();
		return () => {
			request?.abort();
			request = undefined;
			dialog.close();
		};
	});

	function handleClose() {
		// The event can arrive after the dialog was opened again.
		if (!dialog.open) open = false;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (request) return;
		error = '';
		const current = new AbortController();
		request = current;
		try {
			const message = await onsubmit(value, current.signal);
			if (current.signal.aborted) return;
			if (message) error = message;
			else open = false;
		} finally {
			if (request === current) request = undefined;
		}
	}
</script>

<dialog
	bind:this={dialog}
	closedby="any"
	aria-labelledby={`${id}-heading`}
	class="m-auto w-[min(26rem,100vw-2rem)] border-[0.5px] border-white/25 bg-[#0a001d] text-sm text-white/70 backdrop:bg-black/60"
	onclose={handleClose}
>
	<form class="flex flex-col gap-4 p-4" novalidate onsubmit={submit}>
		<h2 id={`${id}-heading`}>{heading}</h2>

		<div class="flex flex-col gap-2">
			<label for={`${id}-field`} class="text-white/50">{label}</label>
			<input
				id={`${id}-field`}
				type="text"
				{inputmode}
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				{placeholder}
				bind:value
				readonly={request !== undefined}
				aria-invalid={error !== ''}
				aria-describedby={`${id}-error`}
				class="border-[0.5px] border-white/25 bg-transparent px-3 py-2 text-white outline-none placeholder:text-white/30 focus:border-white/60"
			/>
			<p id={`${id}-error`} role="alert" class="text-red-300 empty:hidden">{error}</p>
		</div>

		<div class="flex justify-end gap-2">
			<button
				type="button"
				class="cursor-pointer px-3 py-1.5 text-white/50 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60"
				onclick={() => (open = false)}
			>
				Cancel
			</button>
			<button
				type="submit"
				disabled={request !== undefined}
				class="cursor-pointer border-[0.5px] border-white/25 px-3 py-1.5 hover:border-white/60 hover:text-white focus-visible:outline-1 focus-visible:outline-white/60 disabled:pointer-events-none disabled:opacity-50"
			>
				{request ? busy : action}
			</button>
		</div>
	</form>
</dialog>
