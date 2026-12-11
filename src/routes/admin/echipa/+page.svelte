<script lang="ts">
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import SortableRows from '$lib/components/admin/SortableRows.svelte';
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
	let savingOrder = $state(false);
	let orderSaved = $state(false);

	const initials = (name: string) =>
		name
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((p) => p[0])
			.join('')
			.toUpperCase();

	const isBirou = (member: TeamRow) =>
		member.functii.some((f) => f.categorie === 'birou');

	/*
	 * Same order as the public page: the board first, then the extended team.
	 * Within each block, rows keep their stored `ordine`.
	 */
	const displayed = $derived(
		[...items].sort((a, b) => Number(isBirou(b)) - Number(isBirou(a)))
	);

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

	async function persistOrder(next: TeamRow[]) {
		if (savingOrder) return;
		savingOrder = true;
		error = '';
		items = next.map((member, index) => ({ ...member, ordine: index }));
		try {
			const resp = await fetch('/api/admin/content/team/reorder', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ ids: next.map((member) => member.id) })
			});
			if (!resp.ok) {
				error = `Reordonarea a eșuat (${resp.status}).`;
				await load();
				return;
			}
			orderSaved = true;
			setTimeout(() => (orderSaved = false), 2500);
		} catch {
			error = 'Reordonarea a eșuat.';
			await load();
		} finally {
			savingOrder = false;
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
	{#if orderSaved}
		<p class="rounded-lg bg-blue/10 px-4 py-3 text-sm text-blue" role="status">
			Ordinea a fost salvată.
		</p>
	{/if}

	{#if loading}
		<p class="text-sm text-text-muted">Se încarcă…</p>
	{:else if items.length === 0}
		<p class="rounded-xl border border-bg-alt bg-white p-8 text-center text-sm text-text-muted">
			Nu există membri în echipă.
		</p>
	{:else}
		<p class="text-xs text-text-muted">
			Ordinea din listă este ordinea de pe site. Trage de mâner sau folosește săgețile
			pentru a muta un membru. Echipa biroului rămâne mereu deasupra echipei extinse.
		</p>
		<SortableRows
			items={displayed}
			id={(member) => member.id}
			labelOf={(member) => member.nume}
			groupOf={(member) => (isBirou(member) ? 'birou' : 'extinsa')}
			disabled={savingOrder}
			onReorder={persistOrder}
		>
			{#snippet row(member)}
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
			{/snippet}
		</SortableRows>
	{/if}
</div>
