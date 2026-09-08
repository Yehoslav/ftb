<script lang="ts">
	import { onMount } from 'svelte';

	interface EventRow {
		id: number;
		slug: string;
		title: string;
		date: string;
		dateEnd: string | null;
		location: string;
		status: 'draft' | 'published';
	}

	let items = $state<EventRow[]>([]);
	let total = $state(0);
	let loading = $state(true);
	let error = $state('');
	let deleting = $state<number | null>(null);

	const fmt = new Intl.DateTimeFormat('ro', { day: 'numeric', month: 'long', year: 'numeric' });

	function dataInterval(ev: EventRow): string {
		try {
			const start = fmt.format(new Date(ev.date));
			if (!ev.dateEnd) return start;
			return `${start} — ${fmt.format(new Date(ev.dateEnd))}`;
		} catch {
			return ev.date;
		}
	}

	async function load() {
		loading = true;
		error = '';
		try {
			const resp = await fetch('/api/admin/content/events?limit=100');
			if (!resp.ok) {
				error = `Nu am putut încărca evenimentele (${resp.status}).`;
				return;
			}
			const res = (await resp.json()) as { items: EventRow[]; total: number };
			items = res.items;
			total = res.total;
		} finally {
			loading = false;
		}
	}

	async function remove(id: number) {
		if (!confirm('Sigur ștergi acest eveniment? Legăturile cu proiectele vor fi șterse și ele. Acțiunea este definitivă.')) return;
		deleting = id;
		try {
			const resp = await fetch(`/api/admin/content/events/${id}`, { method: 'DELETE' });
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
	<title>Evenimente — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6">
	<header class="flex flex-wrap items-center justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold text-oxford">Evenimente</h1>
			<p class="mt-1 text-sm text-text-muted">{total} evenimente</p>
		</div>
		<a
			href="/admin/evenimente/new"
			class="rounded-lg bg-cerry px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-cerry-dark focus-visible:ring-2 focus-visible:ring-blue"
		>
			+ Eveniment nou
		</a>
	</header>

	{#if error}
		<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{error}</p>
	{/if}

	{#if loading}
		<p class="text-sm text-text-muted">Se încarcă…</p>
	{:else if items.length === 0}
		<p class="rounded-xl border border-bg-alt bg-white p-8 text-center text-sm text-text-muted">
			Nu există evenimente.
		</p>
	{:else}
		<ul class="divide-y divide-bg-alt rounded-xl border border-bg-alt bg-white" role="list">
			{#each items as event (event.id)}
				<li class="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
					<span
						class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-oxford/10 text-oxford"
						aria-hidden="true"
					>
						<i class="fa-regular fa-calendar"></i>
					</span>
					<div class="min-w-0 flex-1">
						<a
							href="/admin/evenimente/{event.id}"
							class="block truncate text-sm font-medium text-text no-underline hover:text-oxford focus-visible:ring-2 focus-visible:ring-blue"
						>
							{event.title}
						</a>
						<div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted">
							<span>{dataInterval(event)}</span>
							{#if event.location}
								<span aria-hidden="true">·</span>
								<span>{event.location}</span>
							{/if}
							{#if event.status !== 'published'}
								<span class="rounded-full bg-sunglow/20 px-2 py-0.5 font-medium text-text">Schiță</span>
							{/if}
						</div>
					</div>
					<div class="flex shrink-0 gap-2">
						<a
							href="/admin/evenimente/{event.id}"
							class="rounded-md border border-bg-alt px-2.5 py-1 text-xs font-medium text-oxford no-underline hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
						>
							Editează
						</a>
						<button
							type="button"
							class="rounded-md border border-bg-alt px-2.5 py-1 text-xs font-medium text-cerry hover:bg-cerry/10 focus-visible:ring-2 focus-visible:ring-cerry disabled:opacity-50"
							disabled={deleting === event.id}
							onclick={() => remove(event.id)}
						>
							{deleting === event.id ? '…' : 'Șterge'}
						</button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>