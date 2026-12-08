<script lang="ts">
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import { onMount } from 'svelte';
	import { resurseCategorii } from '$lib/data/resurse';

	interface PageRow {
		id: number;
		slug: string;
		title: string;
		description: string;
		image: string | null;
		imageWidth?: number | null;
		imageHeight?: number | null;
		categorie: string | null;
		volatility: 'timeless' | 'volatile' | 'critical' | null;
		menuOrder: number;
		status: 'draft' | 'published';
		modified: string | null;
	}

	let items = $state<PageRow[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let error = $state('');
	let deleting = $state<number | null>(null);

	const categorieLabel = (id: string | null) =>
		id ? resurseCategorii.find((c) => c.id === id)?.label ?? id : 'Fără categorie';

	const volatilityLabel: Record<string, string> = {
		timeless: 'Permanent',
		volatile: 'Se actualizează',
		critical: 'Verificare frecventă'
	};

	async function load() {
		loading = true;
		error = '';
		try {
			const resp = await fetch('/api/admin/content/pages?limit=100');
			if (!resp.ok) {
				error = `Nu am putut încărca ghidurile (${resp.status}).`;
				return;
			}
			const res = (await resp.json()) as { items: PageRow[]; total: number };
			items = res.items;
			total = res.total;
		} finally {
			loading = false;
		}
	}

	async function remove(id: number) {
		if (!confirm('Sigur ștergi acest ghid? Acțiunea este definitivă.')) return;
		deleting = id;
		try {
			const resp = await fetch(`/api/admin/content/pages/${id}`, { method: 'DELETE' });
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
	<title>Ghiduri — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6">
	<header class="flex flex-wrap items-center justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold text-oxford">Ghiduri</h1>
			<p class="mt-1 text-sm text-text-muted">{total} pagini în total</p>
		</div>
		<a
			href="/admin/ghiduri/new"
			class="rounded-lg bg-cerry px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-cerry-dark focus-visible:ring-2 focus-visible:ring-blue"
		>
			+ Ghid nou
		</a>
	</header>

	{#if error}
		<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{error}</p>
	{/if}

	{#if loading}
		<p class="text-sm text-text-muted">Se încarcă…</p>
	{:else if items.length === 0}
		<p class="rounded-xl border border-bg-alt bg-white p-8 text-center text-sm text-text-muted">
			Nu există ghiduri.
		</p>
	{:else}
		<ul class="divide-y divide-bg-alt rounded-xl border border-bg-alt bg-white" role="list">
			{#each items as page (page.id)}
				<li class="flex flex-wrap items-center gap-4 px-4 py-3 sm:flex-nowrap">
					{#if page.image}
						<AtlasImage
							src={page.image}
							alt=""
							width={page.imageWidth}
							height={page.imageHeight}
							sizes="64px"
							class="h-12 w-16 shrink-0 rounded-lg object-cover bg-bg-alt"
							loading="lazy"
							fit="cover"
						/>
					{:else}
						<span
							class="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg bg-oxford/10 text-lg text-oxford"
							aria-hidden="true"
						>
							<i class="fa-solid fa-file-lines"></i>
						</span>
					{/if}
					<div class="min-w-0 flex-1">
						<a
							href="/admin/ghiduri/{page.id}"
							class="block truncate text-sm font-medium text-text no-underline hover:text-oxford focus-visible:ring-2 focus-visible:ring-blue"
						>
							{page.title}
						</a>
						<div class="mt-1 flex flex-wrap gap-1">
							<span
								class="rounded-full px-2 py-0.5 text-xs font-medium bg-blue/10 text-blue"
							>
								{categorieLabel(page.categorie)}
							</span>
							{#if page.volatility}
								<span
									class="rounded-full px-2 py-0.5 text-xs font-medium bg-oxford/10 text-oxford"
								>
									{volatilityLabel[page.volatility]}
								</span>
							{/if}
							{#if page.status !== 'published'}
								<span
									class="rounded-full px-2 py-0.5 text-xs font-medium bg-sunglow/20 text-text"
								>
									Schiță
								</span>
							{/if}
						</div>
					</div>
					<div class="flex shrink-0 gap-2">
						<a
							href="/admin/ghiduri/{page.id}"
							class="rounded-md border border-bg-alt px-2.5 py-1 text-xs font-medium text-oxford no-underline hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
						>
							Editează
						</a>
						<button
							type="button"
							class="rounded-md border border-bg-alt px-2.5 py-1 text-xs font-medium text-cerry hover:bg-cerry/10 focus-visible:ring-2 focus-visible:ring-cerry disabled:opacity-50"
							disabled={deleting === page.id}
							onclick={() => remove(page.id)}
						>
							{deleting === page.id ? '…' : 'Șterge'}
						</button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
