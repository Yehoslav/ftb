<script lang="ts">
	import { onMount } from 'svelte';

	interface ProjectOption {
		slug: string;
		titlu: string;
		type: 'hub' | 'edition';
		an: number | null;
	}

	interface Props {
		/** 'post' | 'page' | 'event' */
		contentType: 'post' | 'page' | 'event';
		/** slug-ul conținutului existent; gol pentru elemente noi (se sincronizează la salvare) */
		contentSlug?: string;
		selected?: string[];
	}

	let {
		contentType,
		contentSlug = '',
		selected = $bindable([])
	}: Props = $props();

	let options = $state<ProjectOption[]>([]);
	let loading = $state(true);
	let loadError = $state('');
	let modalOpen = $state(false);
	let search = $state('');

	const huburi = $derived(options.filter((o) => o.type === 'hub'));
	const editii = $derived(options.filter((o) => o.type === 'edition'));

	const cauta = $derived(search.trim().toLocaleLowerCase('ro'));
	const huburiFiltrate = $derived(
		cauta
			? huburi.filter((o) => o.titlu.toLocaleLowerCase('ro').includes(cauta))
			: huburi
	);
	const editiiFiltrate = $derived(
		cauta
			? editii.filter((o) => o.titlu.toLocaleLowerCase('ro').includes(cauta))
			: editii
	);

	const selectedOptions = $derived(
		selected
			.map((slug) => options.find((o) => o.slug === slug))
			.filter((o): o is ProjectOption => o !== undefined)
	);

	function toggle(slug: string) {
		selected = selected.includes(slug)
			? selected.filter((s) => s !== slug)
			: [...selected, slug];
	}

	function chipClass(slug: string): string {
		return selected.includes(slug)
			? 'border-oxford bg-oxford/10 text-oxford'
			: 'border-bg-alt bg-white text-text-muted hover:border-blue hover:text-blue';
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
			const [projResp, linksResp] = await Promise.all([
				fetch('/api/admin/content/projects?limit=100'),
				contentSlug
					? fetch(`/api/admin/content/links?content=${contentType}&slug=${encodeURIComponent(contentSlug)}`)
					: Promise.resolve(null)
			]);
			if (!projResp.ok) {
				loadError = 'Nu am putut încărca lista de proiecte.';
				return;
			}
			const projRes = (await projResp.json()) as { items: ProjectOption[] };
			options = projRes.items;
			if (linksResp && linksResp.ok) {
				const linksRes = (await linksResp.json()) as { projectSlugs: string[] };
				selected = [...linksRes.projectSlugs];
			}
		} finally {
			loading = false;
		}
	});
</script>

<div class="space-y-2">
	<span class="block text-sm font-medium text-text">Proiecte asociate</span>

	{#if loading}
		<p class="text-xs text-text-muted">Se încarcă…</p>
	{:else if loadError}
		<p class="text-xs text-cerry" role="alert">{loadError}</p>
	{:else}
		{#if selectedOptions.length > 0}
			<ul class="flex flex-wrap gap-1.5" role="list">
				{#each selectedOptions as project (project.slug)}
					<li>
						<span
							class="inline-flex items-center gap-1 rounded-full border border-oxford/30 bg-oxford/10 py-0.5 pl-2.5 pr-1 text-xs font-medium text-oxford"
						>
							{project.titlu}{project.type === 'edition' && project.an ? ` · ${project.an}` : ''}
							<button
								type="button"
								class="flex h-4 w-4 items-center justify-center rounded-full text-oxford/70 transition-colors hover:bg-oxford/20 hover:text-oxford focus-visible:ring-2 focus-visible:ring-blue"
								aria-label={`Detasează de „${project.titlu}”`}
								onclick={() => toggle(project.slug)}
							>
								✕
							</button>
						</span>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="text-xs text-text-muted">Niciun proiect asociat.</p>
		{/if}

		<button
			type="button"
			onclick={() => (modalOpen = true)}
			class="w-full rounded-lg border border-dashed border-bg-alt bg-white px-3 py-2 text-sm font-medium text-text-muted transition-colors hover:border-blue hover:text-blue focus-visible:ring-2 focus-visible:ring-blue"
		>
			+ Asociază proiect
		</button>
	{/if}
</div>

{#if modalOpen}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Asociază proiecte"
		tabindex="-1"
	>
		<div class="flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl bg-white p-5">
			<div class="mb-3 flex items-center justify-between gap-4">
				<h2 class="text-lg font-semibold text-text">Asociază proiecte</h2>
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
				placeholder="Caută după titlu…"
				aria-label="Caută proiecte după titlu"
				class="mb-4 w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
			/>

			<div class="min-h-0 flex-1 overflow-y-auto">
				{#if huburiFiltrate.length === 0 && editiiFiltrate.length === 0}
					<p class="py-6 text-center text-sm text-text-muted">Niciun proiect găsit.</p>
				{/if}

				{#if huburiFiltrate.length > 0}
					<p class="mb-1.5 text-xs font-medium uppercase tracking-wide text-text-muted">Proiecte</p>
					<div class="mb-4 flex flex-wrap gap-1.5">
						{#each huburiFiltrate as project (project.slug)}
							<button
								type="button"
								class="rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue {chipClass(project.slug)}"
								aria-pressed={selected.includes(project.slug)}
								onclick={() => toggle(project.slug)}
							>
								{project.titlu}
							</button>
						{/each}
					</div>
				{/if}

				{#if editiiFiltrate.length > 0}
					<p class="mb-1.5 text-xs font-medium uppercase tracking-wide text-text-muted">Ediții</p>
					<div class="flex flex-wrap gap-1.5">
						{#each editiiFiltrate as project (project.slug)}
							<button
								type="button"
								class="rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue {chipClass(project.slug)}"
								aria-pressed={selected.includes(project.slug)}
								onclick={() => toggle(project.slug)}
							>
								{project.titlu}{project.an ? ` · ${project.an}` : ''}
							</button>
						{/each}
					</div>
				{/if}
			</div>

			<div class="mt-4 flex items-center justify-between gap-3 border-t border-bg-alt pt-3">
				<p class="text-xs text-text-muted" aria-live="polite">
					{selected.length === 1 ? '1 proiect selectat' : `${selected.length} proiecte selectate`}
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