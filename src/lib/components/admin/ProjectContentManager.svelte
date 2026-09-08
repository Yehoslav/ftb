<script lang="ts">
	import { onMount } from 'svelte';

	type GroupKey = 'post' | 'page' | 'event';

	interface ItemRow {
		slug: string;
		title: string;
	}

	interface GroupState {
		items: ItemRow[];
		linked: string[];
		loading: boolean;
		error: string;
		pick: string;
		toggling: string | null;
	}

	interface Props {
		projectSlug: string;
		projectTitlu: string;
	}

	let { projectSlug, projectTitlu }: Props = $props();

	const GROUPS: Array<{ key: GroupKey; label: string; api: string; href: string; singular: string }> = [
		{ key: 'post', label: 'Articole', api: 'posts', href: '/admin/postari', singular: 'articol' },
		{ key: 'page', label: 'Ghiduri', api: 'pages', href: '/admin/ghiduri', singular: 'ghid' },
		{ key: 'event', label: 'Evenimente', api: 'events', href: '/admin/evenimente', singular: 'eveniment' }
	];

	function emptyGroup(): GroupState {
		return { items: [], linked: [], loading: true, error: '', pick: '', toggling: null };
	}

	let groups: Record<GroupKey, GroupState> = $state({
		post: emptyGroup(),
		page: emptyGroup(),
		event: emptyGroup()
	});

	const assignedOf = (type: GroupKey): ItemRow[] =>
		groups[type].items.filter((i) => groups[type].linked.includes(i.slug));

	const unassignedOf = (type: GroupKey): ItemRow[] =>
		groups[type].items.filter((i) => !groups[type].linked.includes(i.slug));

	async function loadGroup(type: GroupKey) {
		const g = groups[type];
		const api = GROUPS.find((x) => x.key === type)!.api;
		g.loading = true;
		g.error = '';
		try {
			const [itemsResp, linksResp] = await Promise.all([
				fetch(`/api/admin/content/${api}?limit=100`),
				fetch(`/api/admin/content/links?project=${encodeURIComponent(projectSlug)}&type=${type}`)
			]);
			if (!itemsResp.ok || !linksResp.ok) {
				g.error = 'Nu am putut încărca datele.';
				return;
			}
			const itemsRes = (await itemsResp.json()) as { items: ItemRow[] };
			const linksRes = (await linksResp.json()) as { contentSlugs: string[] };
			g.items = itemsRes.items;
			g.linked = linksRes.contentSlugs;
		} finally {
			g.loading = false;
		}
	}

	async function toggle(type: GroupKey, contentSlug: string, link: boolean) {
		const g = groups[type];
		g.toggling = contentSlug;
		try {
			const resp = await fetch('/api/admin/content/links', {
				method: link ? 'POST' : 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ contentType: type, contentSlug, projectSlug })
			});
			if (!resp.ok) {
				g.error = link ? 'Asocierea a eșuat.' : 'Detasarea a eșuat.';
				return;
			}
			g.linked = link ? [...g.linked, contentSlug] : g.linked.filter((s) => s !== contentSlug);
			if (!link) g.pick = '';
		} finally {
			g.toggling = null;
		}
	}

	onMount(() => {
		for (const { key } of GROUPS) void loadGroup(key);
	});

	const btnPrimary =
		'rounded-md bg-oxford px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50';
	const btnDanger =
		'rounded-md border border-bg-alt px-2.5 py-1.5 text-xs font-medium text-cerry hover:bg-cerry/10 focus-visible:ring-2 focus-visible:ring-cerry disabled:opacity-50';
</script>

<section class="mt-10 space-y-4" aria-label="Conținut asociat proiectului {projectTitlu}">
	<h2 class="text-xl font-bold text-oxford">Conținut asociat</h2>
	<p class="text-sm text-text-muted">
		Asociază articole, ghiduri și evenimente cu „{projectTitlu}”. Sunt incluse automat și
		legăturile făcute din formularul fiecărui element.
	</p>

	{#each GROUPS as group (group.key)}
		{@const g = groups[group.key]}
		{@const assigned = assignedOf(group.key)}
		{@const unassigned = unassignedOf(group.key)}
		<div class="rounded-xl border border-bg-alt bg-white p-4">
			<div class="mb-3 flex items-center justify-between gap-3">
				<h3 class="text-sm font-semibold text-text">
					{group.label}
					<span class="font-normal text-text-muted">({assigned.length})</span>
				</h3>
				<a
					href={group.href}
					class="text-xs font-medium text-blue no-underline hover:text-oxford focus-visible:ring-2 focus-visible:ring-blue"
				>
					Deschide {group.label.toLowerCase()} →
				</a>
			</div>

			{#if g.error}
				<p class="mb-2 rounded-lg bg-cerry/10 px-3 py-2 text-xs text-cerry" role="alert">{g.error}</p>
			{/if}

			{#if g.loading}
				<p class="text-xs text-text-muted">Se încarcă…</p>
			{:else}
				{#if assigned.length > 0}
					<ul class="mb-3 divide-y divide-bg-alt rounded-lg border border-bg-alt" role="list">
						{#each assigned as item (item.slug)}
							<li class="flex items-center gap-3 px-3 py-2">
								<span class="min-w-0 flex-1 truncate text-sm text-text">{item.title}</span>
								<span class="hidden shrink-0 font-mono text-xs text-text-muted sm:block">{item.slug}</span>
								<button
									type="button"
									class={btnDanger}
									disabled={g.toggling === item.slug}
									onclick={() => toggle(group.key, item.slug, false)}
								>
									{g.toggling === item.slug ? '…' : 'Detasează'}
								</button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="mb-3 text-xs text-text-muted">Niciun element asociat încă.</p>
				{/if}

				{#if unassigned.length > 0}
					<div class="flex flex-wrap items-center gap-2">
						<label class="sr-only" for={`pick-${group.key}`}>
							Alege un {group.singular} de asociat
						</label>
						<select
							id={`pick-${group.key}`}
							bind:value={g.pick}
							class="min-w-0 flex-1 rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
						>
							<option value="">— alege un {group.singular} —</option>
							{#each unassigned as item (item.slug)}
								<option value={item.slug}>{item.title}</option>
							{/each}
						</select>
						<button
							type="button"
							class={btnPrimary}
							disabled={!g.pick || g.toggling !== null}
							onclick={() => g.pick && toggle(group.key, g.pick, true)}
						>
							Asociază
						</button>
					</div>
				{/if}
			{/if}
		</div>
	{/each}
</section>