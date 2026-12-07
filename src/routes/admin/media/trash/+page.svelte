<script lang="ts">
	import {
		ArrowLeft,
		FileX2,
		Pin,
		PinOff,
		RotateCcw,
		ScanSearch
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	function epochToDate(value: number | null): Date | null {
		if (value == null) return null;
		return new Date(value > 1e12 ? value : value * 1000);
	}

	const dateFormatter = new Intl.DateTimeFormat('ro-RO', {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	function formatDate(value: number | null): string {
		const date = epochToDate(value);
		return date ? dateFormatter.format(date) : '—';
	}

	function formatBytes(bytes: number): string {
		if (bytes < 1024) return `${bytes} B`;
		const units = ['KB', 'MB', 'GB'];
		let value = bytes / 1024;
		let unit = 0;
		while (value >= 1024 && unit < units.length - 1) {
			value /= 1024;
			unit += 1;
		}
		return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
	}

	const KIND_LABELS: Record<string, string> = {
		image: 'Imagine',
		document: 'Document'
	};
</script>

<svelte:head>
	<title>Coș media — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6">
	<header class="flex flex-wrap items-start justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-oxford">Coș media</h1>
			<p class="mt-1 text-sm text-text-muted">
				Fișierele șterse rămân în coșul Atlas și pot fi restaurate cu același URL.
				{#if data.retentionDays != null}
					Eliminarea definitivă are loc după {data.retentionDays}
					{data.retentionDays === 1 ? 'zi' : 'zile'}, cu excepția fișierelor fixate (★).
				{/if}
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<a
				href="/admin/media/scan"
				class="inline-flex items-center gap-1.5 rounded-lg border border-bg-alt bg-white px-3 py-2 text-sm font-medium text-text no-underline transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
			>
				<ScanSearch class="h-4 w-4" aria-hidden="true" />
				Scanare utilizare
			</a>
			<a
				href="/admin/media"
				class="inline-flex items-center gap-1.5 rounded-lg bg-oxford px-3 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
			>
				<ArrowLeft class="h-4 w-4" aria-hidden="true" />
				Biblioteca media
			</a>
		</div>
	</header>

	{#if form?.success}
		<p
			class="rounded-lg border border-green-600/30 bg-green-50 p-3 text-sm text-green-800"
			role="status"
		>
			{form.success}
		</p>
	{/if}
	{#if form?.message}
		<p class="rounded-lg border border-cerry/30 bg-cerry/5 p-3 text-sm text-cerry" role="alert">
			{form.message}
		</p>
	{/if}
	{#if data.error}
		<p class="rounded-lg border border-cerry/30 bg-cerry/5 p-3 text-sm text-cerry" role="alert">
			{data.error}
		</p>
	{/if}

	{#if data.items.length === 0}
		<p class="rounded-xl border border-bg-alt bg-white p-5 text-sm text-text-muted">
			Coșul este gol. Fișierele șterse din bibliotecă apar aici.
		</p>
	{:else}
		<ul class="space-y-3" role="list">
			{#each data.items as item (item.atlasId)}
				<li class="rounded-xl border border-bg-alt bg-white p-4">
					<div class="flex flex-wrap items-start justify-between gap-4">
						<div class="min-w-0 flex-1">
							<div class="flex flex-wrap items-center gap-2">
								<p class="truncate font-medium text-text" title={item.filename}>
									{#if item.mediaId != null}
										<a
											href={`/admin/media/${item.mediaId}`}
											class="text-oxford no-underline hover:underline focus-visible:ring-2 focus-visible:ring-blue"
										>
											{item.filename}
										</a>
									{:else}
										{item.filename}
									{/if}
								</p>
								{#if item.state === 'deleted'}
									<span class="rounded-full bg-cerry/10 px-2 py-0.5 text-xs font-medium text-cerry">
										în coș
									</span>
								{:else}
									<span class="rounded-full bg-bg-alt px-2 py-0.5 text-xs font-medium text-text-muted">
										eliminat definitiv
									</span>
								{/if}
								{#if item.pinned}
									<span
										class="rounded-full bg-sunglow/30 px-2 py-0.5 text-xs font-medium text-text"
										title="Fișierele fixate nu sunt eliminate automat din coș"
									>
										★ fixat
									</span>
								{/if}
							</div>
							<p class="mt-1 text-xs text-text-muted">
								{KIND_LABELS[item.kind] ?? item.kind} · {item.contentType || 'tip necunoscut'} ·
								{formatBytes(item.bytes)}
								{#if item.state === 'deleted'}
									· șters la {formatDate(item.deletedAt)}
								{:else}
									· eliminat la {formatDate(item.purgedAt)}
								{/if}
								{#if item.mediaId == null}
									· fără rând în registrul media
								{/if}
							</p>
							<p class="mt-1 font-mono text-xs text-text-muted">{item.atlasId}</p>

							{#if item.usages.length > 0}
								<div class="mt-2 rounded-lg bg-bg p-2">
									<p class="text-xs font-medium text-cerry">
										Este încă folosit în {item.usages.length}
										{item.usages.length === 1 ? 'loc' : 'locuri'}:
									</p>
									<ul class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs" role="list">
										{#each item.usages.slice(0, 4) as ref (`${ref.kind}:${ref.id}`)}
											<li>
												<a
													href={ref.href}
													class="font-medium text-oxford underline hover:text-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
												>
													{ref.title}
												</a>
											</li>
										{/each}
										{#if item.usages.length > 4}
											<li class="text-text-muted">
												și încă {item.usages.length - 4}
											</li>
										{/if}
									</ul>
									<p class="mt-1 text-xs text-text-muted">
										Restaurarea readuce fișierul în paginile existente.
									</p>
								</div>
							{:else}
								<p class="mt-2 text-xs text-text-muted">
									Nu mai este folosit în niciun conținut.
								</p>
							{/if}
						</div>

						<div class="flex flex-col gap-2">
							{#if item.state === 'deleted'}
								<form method="POST" action="?/restore">
									<input type="hidden" name="atlasId" value={item.atlasId} />
									<input type="hidden" name="kind" value={item.kind} />
									<button
										type="submit"
										class="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-blue/90 focus-visible:ring-2 focus-visible:ring-blue"
									>
										<RotateCcw class="h-4 w-4" aria-hidden="true" />
										Restaurează
									</button>
								</form>
							{/if}

							{#if item.state === 'deleted'}
								<form method="POST" action="?/pin">
									<input type="hidden" name="atlasId" value={item.atlasId} />
									<input type="hidden" name="kind" value={item.kind} />
									<input type="hidden" name="pinned" value={item.pinned ? 'false' : 'true'} />
									<button
										type="submit"
										class="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-bg-alt px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
									>
										{#if item.pinned}
											<PinOff class="h-4 w-4" aria-hidden="true" />
											Anulează fixarea
										{:else}
											<Pin class="h-4 w-4" aria-hidden="true" />
											Fixează (nu elimina)
										{/if}
									</button>
								</form>
							{/if}

							{#if item.state === 'purged' && item.mediaId != null}
								<form
									method="POST"
									action="?/forget"
									onsubmit={(event) => {
										if (
											!confirm(
												`Elimini „${item.filename}” din registrul local?\n\nAssetul a fost deja eliminat definitiv din Atlas; linkurile rămân rupte.`
											)
										) {
											event.preventDefault();
										}
									}}
								>
									<input type="hidden" name="mediaId" value={item.mediaId} />
									<button
										type="submit"
										class="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-cerry/40 px-3 py-2 text-sm font-medium text-cerry transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
									>
										<FileX2 class="h-4 w-4" aria-hidden="true" />
										Elimină din registru
									</button>
								</form>
							{/if}
						</div>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
