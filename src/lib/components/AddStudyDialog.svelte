<script lang="ts">
	import { fetchStudy, parseStudyId, StudyImportError } from '#lib/lichess.ts';
	import type { Study } from '#lib/repertoire.ts';

	interface Props {
		open: boolean;
		onadd: (study: Study) => void;
	}

	let { open = $bindable(), onadd }: Props = $props();

	let dialog: HTMLDialogElement;
	let link = $state('');
	let error = $state('');
	let request = $state.raw<AbortController>();

	$effect(() => {
		if (open) dialog.showModal();
		else dialog.close();
	});

	function reset() {
		request?.abort();
		request = undefined;
		link = '';
		error = '';
		open = false;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (request) return;

		const id = parseStudyId(link);
		if (!id) {
			error = 'Enter a Lichess study link, like lichess.org/study/abcd1234.';
			return;
		}

		error = '';
		const current = new AbortController();
		request = current;
		try {
			const study = await fetchStudy(id, current.signal);
			if (current.signal.aborted) return;
			onadd(study);
			open = false;
		} catch (cause) {
			if (current.signal.aborted) return;
			if (!(cause instanceof StudyImportError)) throw cause;
			error = cause.message;
		} finally {
			if (request === current) request = undefined;
		}
	}
</script>

<dialog
	bind:this={dialog}
	closedby="any"
	aria-labelledby="add-study-heading"
	class="m-auto w-[min(26rem,100vw-2rem)] border-[0.5px] border-white/25 bg-[#0a001d] text-sm text-white/70 backdrop:bg-black/60"
	onclose={reset}
>
	<form class="flex flex-col gap-4 p-4" novalidate onsubmit={submit}>
		<h2 id="add-study-heading">Add Lichess study</h2>

		<div class="flex flex-col gap-2">
			<label for="study-link" class="text-white/50">Study link</label>
			<input
				id="study-link"
				type="text"
				inputmode="url"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				placeholder="https://lichess.org/study/…"
				bind:value={link}
				readonly={request !== undefined}
				aria-invalid={error !== ''}
				aria-describedby="study-error"
				class="border-[0.5px] border-white/25 bg-transparent px-3 py-2 text-white outline-none placeholder:text-white/30 focus:border-white/60"
			/>
			<p id="study-error" role="alert" class="text-red-300 empty:hidden">{error}</p>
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
				{request ? 'Adding…' : 'Add'}
			</button>
		</div>
	</form>
</dialog>
