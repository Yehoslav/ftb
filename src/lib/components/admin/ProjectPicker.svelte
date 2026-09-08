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
	let initialSlugs = $state<string[]>([]);
	let loading = $state(true);
	let loadError = $state('');

	const huburi = $derived(options.filter((o) => o.type === 'hub'));
	const editii = $derived(options.filter((o) => o.type === 'edition'));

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
				initialSlugs = linksRes.projectSlugs;
				selected = [...initialSlugs];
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
		<fieldset>
			<legend class="sr-only">Alege proiectele cărora le aparține acest conținut</legend>
			{#if huburi.length > 0}
				<p class="mb-1 text-xs font-medium uppercase tracking-wide text-text-muted">Proiecte</p>
				<div class="mb-3 flex flex-wrap gap-1.5">
					{#each huburi as project (project.slug)}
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

			{#if editii.length > 0}
				<p class="mb-1 text-xs font-medium uppercase tracking-wide text-text-muted">Ediții</p>
				<div class="flex flex-wrap gap-1.5">
					{#each editii as project (project.slug)}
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
		</fieldset>
	{/if}
</div>