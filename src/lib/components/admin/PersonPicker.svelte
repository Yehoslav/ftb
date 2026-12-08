<script lang="ts">
	import { onMount } from 'svelte';
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import { portal } from '$lib/actions/portal';

	interface PersonOption {
		id: number;
		nume: string;
		foto: string | null;
		fotoWidth?: number | null;
		fotoHeight?: number | null;
		roles: Array<{ functie: string; categorie: string; anStart: number | null; anEnd: number | null }>;
	}

	interface Props {
		selectedId?: number | null;
		label?: string;
	}

	let {
		selectedId = $bindable(null),
		label = 'Autor'
	}: Props = $props();

	let people = $state<PersonOption[]>([]);
	let loading = $state(true);
	let loadError = $state('');
	let modalOpen = $state(false);
	let search = $state('');

	const cauta = $derived(search.trim().toLocaleLowerCase('ro'));
	const filtrate = $derived(
		cauta
			? people.filter((p) => p.nume.toLocaleLowerCase('ro').includes(cauta))
			: people
	);

	const selected = $derived(people.find((p) => p.id === selectedId) ?? null);

	function functieActuala(person: PersonOption): string {
		const activa = person.roles.filter((r) => r.anEnd == null);
		return activa.map((r) => r.functie).join(' · ');
	}

	function initials(nume: string): string {
		return nume
			.split(' ')
			.map((c) => c[0])
			.join('')
			.slice(0, 2);
	}

	function pick(id: number) {
		selectedId = selectedId === id ? null : id;
		modalOpen = false;
	}

	$effect(() => {
		if (!modalOpen) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') modalOpen = false;
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	});

	onMount(async () => {
		try {
			const resp = await fetch('/api/admin/content/people?limit=100');
			if (!resp.ok) {
				loadError = 'Nu am putut încărca lista de persoane.';
				return;
			}
			const res = (await resp.json()) as { items: PersonOption[] };
			people = res.items;
		} finally {
			loading = false;
		}
	});
</script>

<div class="space-y-2">
	{#if label}
		<span class="block text-[11px] font-semibold uppercase tracking-wide text-text-muted">{label}</span>
	{/if}

	{#if loading}
		<p class="text-xs text-text-muted">Se încarcă…</p>
	{:else if loadError}
		<p class="text-xs text-cerry" role="alert">{loadError}</p>
	{:else if selected}
		<div class="flex items-center gap-3 rounded-lg border border-bg-alt bg-bg p-2.5">
			{#if selected.foto}
				<AtlasImage
					src={selected.foto}
					alt=""
					width={selected.fotoWidth}
					height={selected.fotoHeight}
					sizes="40px"
					class="h-10 w-10 shrink-0 rounded-full object-cover"
				/>
			{:else}
				<div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue text-sm font-bold text-white">
					{initials(selected.nume)}
				</div>
			{/if}
			<div class="min-w-0 flex-1">
				<p class="truncate text-sm font-semibold text-text">{selected.nume}</p>
				{#if functieActuala(selected)}
					<p class="truncate text-xs text-text-muted">{functieActuala(selected)}</p>
				{/if}
			</div>
			<button
				type="button"
				class="flex h-7 w-7 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-cerry/10 hover:text-cerry focus-visible:ring-2 focus-visible:ring-blue"
				aria-label="Scoate autorul"
				onclick={() => (selectedId = null)}
			>
				✕
			</button>
		</div>
	{:else}
		<p class="text-xs text-text-muted">Fără autor atribuit.</p>
	{/if}

	<button
		type="button"
		onclick={() => (modalOpen = true)}
		class="w-full rounded-lg border border-dashed border-bg-alt bg-white px-3 py-2 text-sm font-medium text-text-muted transition-colors hover:border-blue hover:text-blue focus-visible:ring-2 focus-visible:ring-blue"
	>
		{selected ? 'Schimbă autorul' : '+ Alege autor'}
	</button>
</div>

{#if modalOpen}
	<div
		use:portal
		class="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Alege autorul"
		tabindex="-1"
	>
		<div class="flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl bg-white p-5">
			<div class="mb-3 flex items-center justify-between gap-4">
				<h2 class="text-lg font-semibold text-text">Alege autorul</h2>
				<button
					type="button"
					class="rounded-lg px-3 py-1.5 text-xl font-semibold leading-none text-text-muted hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
					aria-label="Închide"
					onclick={() => (modalOpen = false)}
				>
					×
				</button>
			</div>

			<input
				type="search"
				bind:value={search}
				placeholder="Caută după nume…"
				aria-label="Caută persoane după nume"
				class="mb-4 w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			/>

			<div class="min-h-0 flex-1 overflow-y-auto">
				{#if filtrate.length === 0}
					<p class="py-6 text-center text-sm text-text-muted">Nicio persoană găsită.</p>
				{:else}
					<ul class="flex flex-col gap-1" role="list">
						{#each filtrate as person (person.id)}
							<li>
								<button
									type="button"
									class="flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-blue {selectedId ===
									person.id
										? 'border-oxford bg-oxford/10'
										: 'border-transparent hover:bg-bg-alt'}"
									onclick={() => pick(person.id)}
									role="radio"
									aria-checked={selectedId === person.id}
								>
									{#if person.foto}
										<AtlasImage
											src={person.foto}
											alt=""
											width={person.fotoWidth}
											height={person.fotoHeight}
											sizes="36px"
											class="h-9 w-9 shrink-0 rounded-full object-cover"
										/>
									{:else}
										<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-light text-xs font-bold text-blue">
											{initials(person.nume)}
										</div>
									{/if}
									<div class="min-w-0 flex-1">
										<p class="text-sm font-semibold text-text">{person.nume}</p>
										{#if functieActuala(person)}
											<p class="truncate text-xs text-text-muted">{functieActuala(person)}</p>
										{/if}
									</div>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			<div class="mt-4 flex items-center justify-between gap-3 border-t border-bg-alt pt-3">
				<p class="text-xs text-text-muted">
					O singură persoană poate fi autor.
				</p>
				<button
					type="button"
					class="rounded-lg bg-oxford px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
					onclick={() => (modalOpen = false)}
				>
					Gata
				</button>
			</div>
		</div>
	</div>
{/if}
