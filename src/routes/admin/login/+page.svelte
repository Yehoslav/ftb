<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>Autentificare — FTB Admin</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-bg px-4">
	<div class="w-full max-w-md">
		<div class="mb-8 text-center">
			<a href="/admin" class="text-2xl font-bold text-oxford no-underline">FTB Admin</a>
			<p class="mt-2 text-sm text-text-muted">
				Conectează-te cu contul tău de administrare.
			</p>
		</div>

		<form
			method="POST"
			use:enhance
			class="space-y-5 rounded-xl border border-bg-alt bg-white p-6 shadow-sm"
			aria-label="Formular autentificare"
		>
			{#if form?.message}
				<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">
					{form.message}
				</p>
			{/if}

			<div>
				<label for="login-username" class="mb-1.5 block text-sm font-medium text-text">
					Utilizator
				</label>
				<input
					id="login-username"
					name="username"
					type="text"
					required
					autocomplete="username"
					value={form?.values?.username ?? ''}
					class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
			</div>

			<div>
				<label for="login-password" class="mb-1.5 block text-sm font-medium text-text">
					Parolă
				</label>
				<input
					id="login-password"
					name="password"
					type="password"
					required
					autocomplete="current-password"
					class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
			</div>

			<button
				type="submit"
				class="w-full rounded-lg bg-oxford px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
			>
				Conectare
			</button>
		</form>
	</div>
</div>
