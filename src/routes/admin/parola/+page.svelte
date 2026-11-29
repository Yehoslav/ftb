<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>Schimbă parola — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-lg">
	<h1 class="text-xl font-bold text-oxford">Schimbă parola</h1>
	<p class="mt-2 text-sm text-text-muted">
		După schimbare, celelalte dispozitive conectate la acest cont sunt
		deconectate.
	</p>

	<form
		method="POST"
		use:enhance
		class="mt-6 space-y-5 rounded-xl border border-bg-alt bg-white p-6 shadow-sm"
		aria-label="Schimbă parola"
	>
		{#if form?.message}
			<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">
				{form.message}
			</p>
		{/if}
		{#if form?.success}
			<p class="rounded-lg bg-blue/10 px-4 py-3 text-sm text-oxford" role="status">
				{form.success}
			</p>
		{/if}

		<div>
			<label for="parola-current" class="mb-1.5 block text-sm font-medium text-text">
				Parola actuală
			</label>
			<input
				id="parola-current"
				name="current"
				type="password"
				required
				autocomplete="current-password"
				class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			/>
		</div>

		<div>
			<label for="parola-next" class="mb-1.5 block text-sm font-medium text-text">
				Parola nouă
			</label>
			<input
				id="parola-next"
				name="next"
				type="password"
				required
				minlength="12"
				autocomplete="new-password"
				class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			/>
			<p class="mt-2 text-xs text-text-muted">Minim 12 caractere.</p>
		</div>

		<div>
			<label for="parola-confirm" class="mb-1.5 block text-sm font-medium text-text">
				Confirmă parola nouă
			</label>
			<input
				id="parola-confirm"
				name="confirm"
				type="password"
				required
				minlength="12"
				autocomplete="new-password"
				class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			/>
		</div>

		<button
			type="submit"
			class="w-full rounded-lg bg-oxford px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
		>
			Salvează parola
		</button>
	</form>
</div>
