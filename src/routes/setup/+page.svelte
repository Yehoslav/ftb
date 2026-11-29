<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Configurare inițială — FTB Admin</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-bg px-4 py-10">
	<div class="w-full max-w-lg">
		<div class="mb-8 text-center">
			<p class="text-2xl font-bold text-oxford">FTB Admin</p>
			<p class="mt-2 text-sm text-text-muted">
				Creează contul de proprietar. Pagina este disponibilă doar până când
				există primul administrator care se poate autentifica.
			</p>
		</div>

		<form
			method="POST"
			use:enhance
			class="space-y-5 rounded-xl border border-bg-alt bg-white p-6 shadow-sm"
			aria-label="Configurare cont proprietar"
		>
			{#if form?.message}
				<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">
					{form.message}
				</p>
			{/if}

			<div>
				<label for="setup-username" class="mb-1.5 block text-sm font-medium text-text">
					Utilizator
				</label>
				<input
					id="setup-username"
					name="username"
					type="text"
					required
					autocomplete="username"
					value={form?.values?.username ?? data.suggestion}
					class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
				<p class="mt-2 text-xs text-text-muted">
					3–32 de caractere: litere mici, cifre, punct, liniuță sau underscore.
				</p>
			</div>

			<div>
				<label for="setup-name" class="mb-1.5 block text-sm font-medium text-text">
					Nume afișat
				</label>
				<input
					id="setup-name"
					name="displayName"
					type="text"
					required
					autocomplete="name"
					value={form?.values?.displayName ?? ''}
					class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
			</div>

			<div>
				<label for="setup-email" class="mb-1.5 block text-sm font-medium text-text">
					Email <span class="font-normal text-text-muted">(opțional)</span>
				</label>
				<input
					id="setup-email"
					name="email"
					type="email"
					autocomplete="email"
					value={form?.values?.email ?? ''}
					class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
			</div>

			<div>
				<label for="setup-password" class="mb-1.5 block text-sm font-medium text-text">
					Parolă
				</label>
				<input
					id="setup-password"
					name="password"
					type="password"
					required
					minlength="12"
					autocomplete="new-password"
					class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
				<p class="mt-2 text-xs text-text-muted">Minim 12 caractere.</p>
			</div>

			<div>
				<label for="setup-confirm" class="mb-1.5 block text-sm font-medium text-text">
					Confirmă parola
				</label>
				<input
					id="setup-confirm"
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
				Creează contul de proprietar
			</button>
		</form>
	</div>
</div>
