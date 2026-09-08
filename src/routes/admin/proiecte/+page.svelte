<script lang="ts">
	import { onMount } from 'svelte';

	interface ProjectRow {
		id: number;
		slug: string;
		type: 'hub' | 'edition';
		titlu: string;
		categorie: 'anuale' | 'singulare' | null;
		proiectSlug: string | null;
		an: number | null;
		stare: 'planificat' | 'in-desfasurare' | 'finalizat' | null;
		status: 'draft' | 'published';
	}

	const STARE_LABEL: Record<string, string> = {
		planificat: 'Planificat',
		'in-desfasurare': 'În desfășurare',
		finalizat: 'Finalizat'
	};

	let items = $state<ProjectRow[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let error = $state('');
	let deleting = $state<number | null>(null);

	async function load() {
		loading = true;
		error = '';
		try {
			const resp = await fetch('/api/admin/content/projects?limit=100');
			if (!resp.ok) {
				error = `Nu am putut încărca proiectele (${resp.status}).`;
				return;
			}
			const res = (await resp.json()) as { items: ProjectRow[]; total: number };
			items = res.items;
			total = res.total;
		} finally {
			loading = false;
		}
	}

	async function remove(id: number) {
		if (!confirm('Sigur ștergi acest proiect? Legăturile cu articole, ghiduri și evenimente vor fi șterse și ele. Acțiunea este definitivă.')) return;
		deleting = id;
		try {
			const resp = await fetch(`/api/admin/content/projects/${id}`, { method: 'DELETE' });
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
	<title>Proiecte — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6">
	<header class="flex flex-wrap items-center justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold text-oxford">Proiecte</h1>
			<p class="mt-1 text-sm text-text-muted">{total} proiecte și ediții</p>
		</div>
		<a
			href="/admin/proiecte/new"
			class="rounded-lg bg-cerry px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-cerry-dark focus-visible:ring-2 focus-visible:ring-blue"
		>
			+ Proiect nou
		</a>
	</header>

	{#if error}
		<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{error}</p>
	{/if}

	{#if loading}
		<p class="text-sm text-text-muted">Se încarcă…</p>
	{:else if items.length === 0}
		<p class="rounded-xl border border-bg-alt bg-white p-8 text-center text-sm text-text-muted">
			Nu există proiecte.
		</p>
	{:else}
		<ul class="divide-y divide-bg-alt rounded-xl border border-bg-alt bg-white" role="list">
			{#each items as project (project.id)}
				<li class="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
					<span
						class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium {project.type === 'hub'
							? 'bg-oxford/10 text-oxford'
							: 'bg-blue/10 text-blue'}"
					>
						{project.type === 'hub' ? 'Proiect' : 'Ediție'}
					</span>
					<div class="min-w-0 flex-1">
						<a
							href="/admin/proiecte/{project.id}"
							class="block truncate text-sm font-medium text-text no-underline hover:text-oxford focus-visible:ring-2 focus-visible:ring-blue"
						>
							{project.titlu}
							{#if project.type === 'edition' && project.an}
								<span class="text-text-muted">· {project.an}</span>
							{/if}
						</a>
						<div class="mt-1 flex flex-wrap gap-1">
							{#if project.type === 'hub' && project.categorie}
								<span class="rounded-full bg-bg-alt px-2 py-0.5 text-xs text-text-muted">
									{project.categorie === 'anuale' ? 'Anual' : 'Singular'}
								</span>
							{/if}
							{#if project.proiectSlug}
								<span class="rounded-full bg-bg-alt px-2 py-0.5 text-xs text-text-muted font-mono">
									↳ {project.proiectSlug}
								</span>
							{/if}
							{#if project.stare}
								<span
									class="rounded-full px-2 py-0.5 text-xs font-medium {project.stare === 'finalizat'
										? 'bg-bg-alt text-text-muted'
										: 'bg-sunglow/20 text-text'}"
								>
									{STARE_LABEL[project.stare]}
								</span>
							{/if}
							{#if project.status !== 'published'}
								<span class="rounded-full bg-sunglow/20 px-2 py-0.5 text-xs font-medium text-text">
									Schiță
								</span>
							{/if}
						</div>
					</div>
					<div class="flex shrink-0 gap-2">
						<a
							href="/admin/proiecte/{project.id}"
							class="rounded-md border border-bg-alt px-2.5 py-1 text-xs font-medium text-oxford no-underline hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
						>
							Editează
						</a>
						<button
							type="button"
							class="rounded-md border border-bg-alt px-2.5 py-1 text-xs font-medium text-cerry hover:bg-cerry/10 focus-visible:ring-2 focus-visible:ring-cerry disabled:opacity-50"
							disabled={deleting === project.id}
							onclick={() => remove(project.id)}
						>
							{deleting === project.id ? '…' : 'Șterge'}
						</button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>