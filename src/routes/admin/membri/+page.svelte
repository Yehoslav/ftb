<script lang="ts">
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import { onMount } from 'svelte';

	interface MemberRow {
		id: number;
		abreviere: string;
		nume: string;
		oras: string;
		logo: string | null;
		logoWidth?: number | null;
		logoHeight?: number | null;
		categorii: Array<'fondator' | 'activ' | 'candidat' | 'potential'>;
		ordine: number;
	}

	const CAT_LABEL: Record<string, string> = {
		fondator: 'Fondator',
		activ: 'Activ',
		candidat: 'Candidat',
		potential: 'Potencial'
	};

	let items = $state<MemberRow[]>([]);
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
			const resp = await fetch('/api/admin/content/members?limit=100');
			if (!resp.ok) {
				error = `Nu am putut încărca organizațiile (${resp.status}).`;
				return;
			}
			const res = (await resp.json()) as { items: MemberRow[]; total: number };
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
				fetch(`/api/admin/content/members/${a.id}`, {
					method: 'PUT',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ ordine: b.ordine })
				}),
				fetch(`/api/admin/content/members/${b.id}`, {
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
		if (!confirm('Sigur ștergi această organizație? Acțiunea este definitivă.')) return;
		deleting = id;
		try {
			const resp = await fetch(`/api/admin/content/members/${id}`, { method: 'DELETE' });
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
	<title>Organizații membre — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6">
	<header class="flex flex-wrap items-center justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold text-oxford">Organizații membre</h1>
			<p class="mt-1 text-sm text-text-muted">{total} organizații în total</p>
		</div>
		<a
			href="/admin/membri/new"
			class="rounded-lg bg-cerry px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-cerry-dark focus-visible:ring-2 focus-visible:ring-blue"
		>
			+ Organizație nouă
		</a>
	</header>

	{#if error}
		<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{error}</p>
	{/if}

	{#if loading}
		<p class="text-sm text-text-muted">Se încarcă…</p>
	{:else if items.length === 0}
		<p class="rounded-xl border border-bg-alt bg-white p-8 text-center text-sm text-text-muted">
			Nu există organizații membre.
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
							aria-label={`Mută „{member.abreviere}” mai sus în listă`}
							disabled={reordering || i === 0}
							onclick={() => move(i, -1)}
						>
							▲
						</button>
						<button
							type="button"
							class="mt-1 flex h-7 w-7 items-center justify-center rounded border border-bg-alt text-xs text-text-muted hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
							title="Mută mai jos"
							aria-label={`Mută „{member.abreviere}” mai jos în listă`}
							disabled={reordering || i === items.length - 1}
							onclick={() => move(i, 1)}
						>
							▼
						</button>
					</div>
					{#if member.logo}
						<AtlasImage
							src={member.logo}
							alt=""
							width={member.logoWidth}
							height={member.logoHeight}
							sizes="48px"
							class="h-12 w-12 shrink-0 rounded-md object-contain"
							loading="lazy"
							fit="contain"
						/>
					{:else}
						<span
							class="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-oxford/10 text-sm font-semibold text-oxford"
							aria-hidden="true"
						>
							{initials(member.abreviere || member.nume)}
						</span>
					{/if}
					<div class="min-w-0 flex-1">
						<a
							href="/admin/membri/{member.id}"
							class="block truncate text-sm font-medium text-text no-underline hover:text-oxford focus-visible:ring-2 focus-visible:ring-blue"
						>
							{member.abreviere}
							<span class="text-text-muted">— {member.nume}</span>
						</a>
						<p class="truncate text-xs text-text-muted">{member.oras}</p>
					</div>
					{#if member.categorii.length > 0}
						<div class="flex shrink-0 flex-wrap gap-1">
							{#each member.categorii as cat}
								<span
									class="rounded-full px-2 py-0.5 text-xs font-medium {cat === 'fondator'
										? 'bg-cerry/10 text-cerry'
										: cat === 'activ'
											? 'bg-oxford/10 text-oxford'
											: cat === 'candidat'
												? 'bg-blue/10 text-blue'
												: 'bg-bg-alt text-text-muted'}"
								>
									{CAT_LABEL[cat]}
								</span>
							{/each}
						</div>
					{/if}
					<div class="flex shrink-0 gap-2">
						<a
							href="/admin/membri/{member.id}"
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
