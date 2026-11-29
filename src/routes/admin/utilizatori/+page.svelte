<script lang="ts">
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const dateFormat = new Intl.DateTimeFormat('ro-RO', {
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	});

	function confirmDelete(username: string): boolean {
		return confirm(`Ștergi definitiv utilizatorul „${username}”?`);
	}
</script>

<svelte:head>
	<title>Utilizatori — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-4xl">
	<h1 class="text-xl font-bold text-oxford">Utilizatori</h1>
	<p class="mt-2 text-sm text-text-muted">
		Conturile care se pot autentifica în administrare. Cel puțin un
		administrator trebuie să rămână activ.
	</p>

	{#if form?.message}
		<p class="mt-4 rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">
			{form.message}
		</p>
	{/if}
	{#if form?.success}
		<p class="mt-4 rounded-lg bg-blue/10 px-4 py-3 text-sm text-oxford" role="status">
			{form.success}
		</p>
	{/if}

	<form
		method="POST"
		action="?/create"
		class="mt-6 space-y-4 rounded-xl border border-bg-alt bg-white p-6 shadow-sm"
		aria-label="Adaugă utilizator"
	>
		<h2 class="text-base font-semibold text-oxford">Adaugă un utilizator</h2>

		<div class="grid gap-3 sm:grid-cols-2">
			<div>
				<label for="new-username" class="mb-1.5 block text-sm font-medium text-text">
					Utilizator
				</label>
				<input
					id="new-username"
					name="username"
					type="text"
					required
					autocomplete="off"
					class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
			</div>
			<div>
				<label for="new-name" class="mb-1.5 block text-sm font-medium text-text">
					Nume afișat
				</label>
				<input
					id="new-name"
					name="displayName"
					type="text"
					required
					class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
			</div>
			<div>
				<label for="new-email" class="mb-1.5 block text-sm font-medium text-text">
					Email <span class="font-normal text-text-muted">(opțional)</span>
				</label>
				<input
					id="new-email"
					name="email"
					type="email"
					class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
			</div>
			<div>
				<label for="new-role" class="mb-1.5 block text-sm font-medium text-text">
					Rol
				</label>
				<select
					id="new-role"
					name="role"
					class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				>
					<option value="editor">Editor</option>
					<option value="admin">Administrator</option>
				</select>
			</div>
			<div class="sm:col-span-2">
				<label for="new-password" class="mb-1.5 block text-sm font-medium text-text">
					Parolă inițială
				</label>
				<input
					id="new-password"
					name="password"
					type="password"
					required
					minlength="12"
					autocomplete="new-password"
					class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				/>
				<p class="mt-2 text-xs text-text-muted">Minim 12 caractere.</p>
			</div>
		</div>

		<button
			type="submit"
			class="rounded-lg bg-oxford px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
		>
			Creează utilizatorul
		</button>
	</form>

	<ul class="mt-6 space-y-4" role="list">
		{#each data.users as user (user.id)}
			<li class="rounded-xl border border-bg-alt bg-white p-5 shadow-sm">
				<div class="flex flex-wrap items-baseline justify-between gap-2">
					<div>
						<p class="font-semibold text-text">{user.displayName}</p>
						<p class="text-xs text-text-muted">
							@{user.username} · {user.role === 'admin' ? 'Administrator' : 'Editor'}
							{#if !user.hasPassword}· fără parolă{/if}
							{#if user.lastLogin}
								· ultima autentificare {dateFormat.format(user.lastLogin)}
							{/if}
						</p>
					</div>
				</div>

				<form
					method="POST"
					action="?/update"
					class="mt-3 grid gap-2 sm:grid-cols-4"
					aria-label={`Modifică ${user.username}`}
				>
					<input type="hidden" name="id" value={user.id} />
					<label class="sr-only" for={`user-${user.id}-name`}>Nume afișat</label>
					<input
						id={`user-${user.id}-name`}
						name="displayName"
						type="text"
						required
						value={user.displayName}
						class="rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					/>
					<label class="sr-only" for={`user-${user.id}-email`}>Email</label>
					<input
						id={`user-${user.id}-email`}
						name="email"
						type="email"
						value={user.email ?? ''}
						placeholder="Email"
						class="rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					/>
					<label class="sr-only" for={`user-${user.id}-role`}>Rol</label>
					<select
						id={`user-${user.id}-role`}
						name="role"
						class="rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					>
						<option value="editor" selected={user.role === 'editor'}>Editor</option>
						<option value="admin" selected={user.role === 'admin'}>Administrator</option>
					</select>
					<button
						type="submit"
						class="rounded-lg border border-bg-alt px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
					>
						Salvează
					</button>
				</form>

				<div class="mt-3 flex flex-wrap items-center gap-2">
					<form
						method="POST"
						action="?/reset"
						class="flex flex-wrap items-center gap-2"
						aria-label={`Resetează parola pentru ${user.username}`}
					>
						<input type="hidden" name="id" value={user.id} />
						<label class="sr-only" for={`user-${user.id}-password`}>
							Parolă nouă
						</label>
						<input
							id={`user-${user.id}-password`}
							name="password"
							type="password"
							required
							minlength="12"
							autocomplete="new-password"
							placeholder="Parolă nouă"
							class="w-48 rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
						/>
						<button
							type="submit"
							class="rounded-lg border border-bg-alt px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
						>
							Resetează parola
						</button>
					</form>

					<form
						method="POST"
						action="?/delete"
						onsubmit={(event) => {
							if (!confirmDelete(user.username)) event.preventDefault();
						}}
					>
						<input type="hidden" name="id" value={user.id} />
						<button
							type="submit"
							class="rounded-lg px-3 py-2 text-sm font-medium text-cerry transition-colors hover:bg-cerry/10 focus-visible:ring-2 focus-visible:ring-cerry"
						>
							Șterge
						</button>
					</form>
				</div>
			</li>
		{/each}
	</ul>
</div>
