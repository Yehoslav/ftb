<script lang="ts">
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import { onMount } from 'svelte';

	interface TeamRow {
		id: number;
		nume: string;
		functii: Array<{ functie: string; categorie: 'birou' | 'extinsa' }>;
		foto: string | null;
		fotoWidth?: number | null;
		fotoHeight?: number | null;
		ordine: number;
	}

	const CAT_LABEL: Record<string, string> = {
		birou: 'Birou',
		extinsa: 'Echipă extinsă'
	};

	let items = $state<TeamRow[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let error = $state('');
	let deleting = $state<number | null>(null);
	let reordering = $state(false);

	const initials = (name: string) =>
		name
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((p) => p[0])
			.join('')
			.toUpperCase();

	async function load() {
		loading = true;
		error = '';
		try {
			const resp = await fetch('/api/admin/content/team?limit=100');
			if (!resp.ok) {
				error = `Nu am putut încărca echipa (${resp.status}).`;
				return;
			}
			const res = (await resp.json()) as { items: TeamRow[]; total: number };
			items = res.items;
			total = res.total;
		} finally {
			loading = false;
		}
	}

	async function move(i: number, dir: -1 | 1) {
		const j = i + dir;
		if (j < 0 || j >= items.length) return;
		const a = items[i];
		const b = items[j];
		reordering = true;
		try {
			const results = await Promise.all([
				fetch(`/api/admin/content/team/${a.id}`, {
					method: 'PUT',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ ordine: b.ordine })
				}),
				fetch(`/api/admin/content/team/${b.id}`, {
					method: 'PUT',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ ordine: a.ordine })
				})
			]);
			if (!results.every((r) => r.ok)) {
				error = 'Reordonarea a eșuat.';
				return;
			}
			await load();
		} finally {
			reordering = false;
		}
	}

	async function remove(id: number) {
		if (!confirm('Sigur ștergi acest membru din echipă? Acțiunea este definitivă.')) return;
		deleting = id;
		try {
			const resp = await fetch(`/api/admin/content/team/${id}`, { method: 'DELETE' });
			if (!resp.ok) {
				error = 'Ștergerea a eșuat.';
				return;
			}
			await load();
		} finally {
			deleting = null;
		}
	}

	onMount(() => {
		load();
	});
</script>

<svelte:head>
	<title>Echipă — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6">
	<header class="flex flex-wrap items-center justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold text-oxford">Echipă</h1>
			<p class="mt-1 text-sm text-text-muted">{total} membri în total</p>
		</div>
		<a
			href="/admin/echipa/new"
			class="rounded-lg bg-cerry px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-cerry-dark focus-visible:ring-2 focus-visible:ring-blue"
		>
			+ Membru nou
		</a>
	</header>

	{#if error}
		<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{error}</p>
	{/if}

	{#if loading}
		<p class="text-sm text-text-muted">Se încarcă…</p>
	{:else if items.length === 0}
		<p class="rounded-xl border border-bg-alt bg-white p-8 text-center text-sm text-text-muted">
			Nu există membri în echipă.
		</p>
	{:else}
		<ul class="divide-y divide-bg-alt rounded-xl border border-bg-alt bg-white" role="list">
			{#each items as member, i (member.id)}
				<li class="flex flex-wrap items-center gap-4 px-4 py-3 sm:flex-nowrap">
					<div class="flex flex-col">
						<button
							type="button"
							class="flex h-7 w-7 items-center justify-center rounded border border-bg-alt text-xs text-text-muted hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
							title="Mută mai sus"
							aria-label={`Mută „{member.nume}” mai sus în listă`}
							disabled={reordering || i === 0}
							onclick={() => move(i, -1)}
						>
							▲
						</button>
						<button
							type="button"
							class="mt-1 flex h-7 w-7 items-center justify-center rounded border border-bg-alt text-xs text-text-muted hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
							title="Mută mai jos"
							aria-label={`Mută „{member.nume}” mai jos în listă`}
							disabled={reordering || i === items.length - 1}
							onclick={() => move(i, 1)}
						>
							▼
						</button>
					</div>
					{#if member.foto}
						<AtlasImage
							src={member.foto}
							alt=""
							width={member.fotoWidth}
							height={member.fotoHeight}
							sizes="48px"
							class="h-12 w-12 shrink-0 rounded-full object-cover"
							loading="lazy"
						/>
					{:else}
						<span
							class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-oxford/10 text-sm font-semibold text-oxford"
							aria-hidden="true"
						>
							{initials(member.nume)}
						</span>
					{/if}
					<div class="min-w-0 flex-1">
						<a
							href="/admin/echipa/{member.id}"
							class="block truncate text-sm font-medium text-text no-underline hover:text-oxford focus-visible:ring-2 focus-visible:ring-blue"
						>
							{member.nume}
						</a>
						{#if member.functii.length > 0}
							<div class="mt-1 flex flex-wrap gap-1">
								{#each member.functii as functie}
									<span
										class="rounded-full px-2 py-0.5 text-xs font-medium {functie.categorie === 'birou'
											? 'bg-oxford/10 text-oxford'
											: 'bg-blue/10 text-blue'}"
									>
										{CAT_LABEL[functie.categorie]} — {functie.functie}
									</span>
								{/each}
							</div>
						{/if}
					</div>
					<div class="flex shrink-0 gap-2">
						<a
							href="/admin/echipa/{member.id}"
							class="rounded-md border border-bg-alt px-2.5 py-1 text-xs font-medium text-oxford no-underline hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
						>
							Editează
						</a>
						<button
							type="button"
							class="rounded-md border border-bg-alt px-2.5 py-1 text-xs font-medium text-cerry hover:bg-cerry/10 focus-visible:ring-2 focus-visible:ring-cerry disabled:opacity-50"
							disabled={deleting === member.id}
							onclick={() => remove(member.id)}
						>
							{deleting === member.id ? '…' : 'Șterge'}
						</button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
