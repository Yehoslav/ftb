<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let includeAtlas = $state(true);
	let includeDb = $state(true);
	let shallow = $state(false);
	let busy = $state(false);
	let restoreAtlas = $state(true);
	let restoreDb = $state(true);

	let fileInput = $state<HTMLInputElement | null>(null);
	let selectedFile = $state<File | null>(null);
	let uploading = $state(false);
	let uploadProgress = $state<number | null>(null);
	let uploadError = $state<string | null>(null);
	let uploadOk = $state<string | null>(null);

	function onFileChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		selectedFile = input.files?.[0] ?? null;
		uploadError = null;
		uploadOk = null;
		uploadProgress = null;
	}

	function startUpload() {
		if (!selectedFile || uploading) return;
		const file = selectedFile;
		uploading = true;
		uploadProgress = 0;
		uploadError = null;
		uploadOk = null;
		const xhr = new XMLHttpRequest();
		xhr.open('POST', '/admin/backup/upload');
		xhr.setRequestHeader('Content-Type', 'application/x-tar');
		xhr.upload.onprogress = (event) => {
			if (event.lengthComputable) uploadProgress = event.loaded / event.total;
		};
		xhr.onload = async () => {
			uploading = false;
			let body: { name?: string; message?: string } = {};
			try {
				body = JSON.parse(xhr.responseText || '{}');
			} catch {
				// non-JSON error body
			}
			if (xhr.status >= 200 && xhr.status < 300 && body.name) {
				uploadProgress = 1;
				uploadOk = `Backup importat: ${body.name}.`;
				selectedFile = null;
				if (fileInput) fileInput.value = '';
				await invalidateAll();
			} else {
				uploadError = body.message ?? `Importul a eșuat (HTTP ${xhr.status}).`;
			}
		};
		xhr.onerror = () => {
			uploading = false;
			uploadError = 'Rețeaua a eșuat în timpul importului.';
		};
		xhr.send(file);
	}

	const canCreate = $derived(
		(includeAtlas && data.runtime.atlasConfigured) || (includeDb && data.runtime.dbIsLocal)
	);

	function formatDate(ts: number): string {
		if (!ts) return '—';
		return new Date(ts * 1000).toLocaleString('ro-RO', {
			year: 'numeric',
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	function onEnhance() {
		busy = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			busy = false;
			await update();
		};
	}
</script>

<svelte:head>
	<title>Backup & Restore — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-8">
	<header>
		<h1 class="text-2xl font-bold text-oxford">Backup & restaurare</h1>
		<p class="mt-1 text-sm text-text-muted">
			Creează un set de backup care include baza de date a aplicației și/sau media Atlas.
			Restaurarea aplică ambele componente din același moment (recomandat).
		</p>
	</header>

	{#if data.backupsError}
		<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{data.backupsError}</p>
	{/if}
	{#if form?.message}
		<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{form.message}</p>
	{/if}
	{#if form?.success}
		<p class="rounded-lg bg-blue/10 px-4 py-3 text-sm text-oxford" role="status">{form.success}</p>
	{/if}

	<section class="rounded-xl border border-bg-alt bg-white p-5" aria-labelledby="backup-status">
		<h2 id="backup-status" class="text-base font-semibold text-text">Stare</h2>
		<dl class="mt-3 grid gap-3 text-sm sm:grid-cols-2">
			<div>
				<dt class="text-text-muted">Baza de date (locală)</dt>
				<dd class="font-medium text-text">
					{#if data.runtime.dbIsLocal}
						<span class="text-green-700">locală</span>
						<span class="block truncate text-xs font-normal text-text-muted" title={data.runtime.dbPath ?? ''}>{data.runtime.dbPath}</span>
					{:else}
						<span class="text-orange-700">remote (Turso)</span>
						<span class="block text-xs font-normal text-text-muted">Backup/restore DB din UI disponibil doar pentru DB locală (file:). Pentru Turso folosește uneltele Turso.</span>
					{/if}
				</dd>
			</div>
			<div>
				<dt class="text-text-muted">Atlas (media)</dt>
				<dd class="font-medium text-text">
					{#if data.atlas?.ok}
						<span class="text-green-700">gata</span>
						<span class="block text-xs font-normal text-text-muted">{data.runtime.atlasBaseUrl} · v{data.atlas.version} · api {data.atlas.api}</span>
					{:else if data.runtime.atlasConfigured}
						<span class="text-cerry">indisponibil</span>
						<span class="block text-xs font-normal text-text-muted">{data.runtime.atlasBaseUrl}</span>
					{:else}
						<span class="text-text-muted">neconfigurat</span>
					{/if}
				</dd>
			</div>
		</dl>
	</section>

	<section class="rounded-xl border border-bg-alt bg-white p-5" aria-labelledby="create-backup">
		<h2 id="create-backup" class="text-base font-semibold text-text">Creează backup</h2>
		<p class="mt-1 text-sm text-text-muted">
			Setul va fi salvat pe server în <code class="rounded bg-bg px-1">{data.runtime.backupsDir}</code>.
			Backup-ul rulează pe server (poate dura la arhive mari).
		</p>

		<form method="POST" action="?/create" use:enhance={onEnhance} class="mt-4 space-y-4">
			<div class="space-y-2">
				<label class="flex items-start gap-3 text-sm">
					<input type="checkbox" name="includeDb" bind:checked={includeDb} disabled={!data.runtime.dbIsLocal} class="mt-0.5" />
					<span>
						<span class="font-medium text-text">Baza de date a aplicației</span>
						<span class="block text-text-muted">Postări, pagini, evenimente, membri, echipă, registrul media. (Snapshot consistent SQLite.)</span>
					</span>
				</label>
				<label class="flex items-start gap-3 text-sm">
					<input type="checkbox" name="includeAtlas" bind:checked={includeAtlas} disabled={!data.runtime.atlasConfigured} class="mt-0.5" />
					<span>
						<span class="font-medium text-text">Media Atlas</span>
						<span class="block text-text-muted">Fișierele și renditions din Atlas (prin API-ul Atlas). Necesită Atlas configurat și disponibil.</span>
					</span>
				</label>
				<label class="ml-7 flex items-start gap-3 text-sm">
					<input type="checkbox" name="shallow" bind:checked={shallow} disabled={!includeAtlas || !data.runtime.atlasConfigured} class="mt-0.5" />
					<span>
						<span class="font-medium text-text">Shallow (fără renditions)</span>
						<span class="block text-text-muted">Mai mic: include originalele; renditions se pot regenera după restore. Recomandat pentru copii rapide.</span>
					</span>
				</label>
			</div>

			<div class="flex items-center gap-3">
				<button
					type="submit"
					disabled={busy || !canCreate}
					class="rounded-lg bg-oxford px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-oxford-light disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-blue"
				>
					{busy ? 'Se creează…' : 'Creează backup'}
				</button>
				{#if includeAtlas && includeDb}
					<span class="text-xs text-text-muted">Recomandat: DB + Atlas din același moment.</span>
				{/if}
			</div>
		</form>
	</section>

	<section class="rounded-xl border border-bg-alt bg-white p-5" aria-labelledby="import-backup">
		<h2 id="import-backup" class="text-base font-semibold text-text">Importă backup</h2>
		<p class="mt-1 text-sm text-text-muted">
			Încarcă o arhivă <code class="rounded bg-bg px-1">.tar</code> creată cu „Descarcă toate” pe alt server.
			Arhiva este verificată (manifest + checksum) și adăugată în listă; restaurarea rămâne un pas separat.
		</p>
		<div class="mt-4 space-y-3">
			<input
				bind:this={fileInput}
				type="file"
				accept=".tar,application/x-tar"
				onchange={onFileChange}
				disabled={uploading}
				class="block w-full text-sm text-text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-bg-alt file:px-3 file:py-2 file:text-sm file:font-medium file:text-oxford"
			/>
			{#if uploadProgress !== null}
				<div
					class="h-2 w-full overflow-hidden rounded-full bg-bg-alt"
					role="progressbar"
					aria-label="Progresul încărcării"
					aria-valuemin="0"
					aria-valuemax="100"
					aria-valuenow={Math.round((uploadProgress ?? 0) * 100)}
				>
					<div class="h-full rounded-full bg-oxford transition-[width] duration-150" style={`width: ${Math.round((uploadProgress ?? 0) * 100)}%`}></div>
				</div>
			{/if}
			{#if uploadError}
				<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{uploadError}</p>
			{/if}
			{#if uploadOk}
				<p class="rounded-lg bg-blue/10 px-4 py-3 text-sm text-oxford" role="status">{uploadOk}</p>
			{/if}
			<button
				type="button"
				onclick={startUpload}
				disabled={uploading || !selectedFile}
				class="rounded-lg bg-oxford px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-oxford-light disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-blue"
			>
				{uploading ? 'Se încarcă…' : 'Încarcă arhiva'}
			</button>
		</div>
	</section>

	<section class="space-y-4" aria-labelledby="existing-backups">
		<div class="flex items-end justify-between gap-4">
			<div>
				<h2 id="existing-backups" class="text-base font-semibold text-text">Backup-uri existente</h2>
				<p class="mt-1 text-sm text-text-muted">Fișierele rămân pe server. Poți descărca componentele sau restaura.</p>
			</div>
		</div>

		{#if data.sets.length === 0}
			<p class="rounded-xl border border-bg-alt bg-white p-5 text-sm text-text-muted">Nu există backup-uri încă.</p>
		{:else}
			<ul class="space-y-4" role="list">
				{#each data.sets as set (set.name)}
					<li class="rounded-xl border border-bg-alt bg-white p-5">
						<div class="flex flex-wrap items-start justify-between gap-3">
							<div>
								<p class="font-semibold text-text">{set.name}</p>
								<p class="mt-0.5 text-sm text-text-muted">{formatDate(set.createdAt)} · {set.totalLabel}</p>
								<div class="mt-2 flex flex-wrap gap-2 text-xs">
									{#if set.hasDb}
										<span class="rounded-full bg-blue/10 px-2.5 py-1 text-oxford">DB {set.dbLabel}</span>
									{/if}
									{#if set.hasAtlas}
										<span class="rounded-full bg-orange/10 px-2.5 py-1 text-text">Atlas {set.atlasLabel}{set.shallow ? ' · shallow' : ''}</span>
									{/if}
									{#if set.legacy}
										<span class="rounded-full bg-orange/10 px-2.5 py-1 text-text" title="Fără informații de versiune">legacy</span>
									{:else if set.appVersion}
										<span class="rounded-full bg-bg-alt px-2.5 py-1 text-text-muted">v{set.appVersion}</span>
									{/if}
								</div>
							</div>
							<div class="flex flex-wrap gap-2">
								<a class="rounded-lg bg-oxford px-3 py-1.5 text-xs font-semibold text-white no-underline transition-colors hover:bg-oxford-light" href="/admin/backup/{encodeURIComponent(set.name)}/download?file=all" download>Descarcă toate (.tar)</a>
								{#if set.hasDb}
									<a class="rounded-lg border border-bg-alt px-3 py-1.5 text-xs font-medium text-oxford no-underline hover:bg-bg-alt" href="/admin/backup/{encodeURIComponent(set.name)}/download?file=db" download>Descarcă DB</a>
								{/if}
								{#if set.hasAtlas}
									<a class="rounded-lg border border-bg-alt px-3 py-1.5 text-xs font-medium text-oxford no-underline hover:bg-bg-alt" href="/admin/backup/{encodeURIComponent(set.name)}/download?file=atlas" download>Descarcă Atlas</a>
								{/if}
								<a class="rounded-lg border border-bg-alt px-3 py-1.5 text-xs font-medium text-text no-underline hover:bg-bg-alt" href="/admin/backup/{encodeURIComponent(set.name)}/download?file=manifest" download>Manifest</a>
							</div>
						</div>

						<details class="mt-4">
							<summary class="cursor-pointer text-sm font-medium text-oxford">Restaurează / șterge</summary>
							<div class="mt-4 space-y-4 border-t border-bg-alt pt-4">
								<div class="rounded-lg bg-orange/10 p-3 text-sm text-text">
									<strong>Atenție:</strong> restaurarea suprascrie datele curente. Pentru Atlas, asset IDs rămân stabile.
									Pentru DB locală, fișierul este înlocuit (oprește aplicația pe host pentru siguranță maximă; pe un singur proces poate necesita restart).
									Nu folosi restore DB din UI pe o bază Turso remote.
								</div>

								<form method="POST" action="?/restore" use:enhance={onEnhance} class="space-y-3">
									<input type="hidden" name="name" value={set.name} />
									{#if set.legacy}
										<label class="flex items-start gap-2 rounded-lg bg-orange/10 p-3 text-sm text-text">
											<input type="checkbox" name="acknowledgeLegacy" class="mt-0.5" />
											<span>Backup legacy (fără versiunea aplicației sau schema DB). Am verificat manual că este compatibil cu această instanță.</span>
										</label>
									{/if}
									<div class="flex flex-wrap gap-4 text-sm">
										<label class="flex items-center gap-2">
											<input type="checkbox" name="restoreDb" checked={set.hasDb && data.runtime.dbIsLocal} disabled={!set.hasDb || !data.runtime.dbIsLocal} />
											<span>Restaurează DB</span>
										</label>
										<label class="flex items-center gap-2">
											<input type="checkbox" name="restoreAtlas" checked={set.hasAtlas && data.runtime.atlasConfigured} disabled={!set.hasAtlas || !data.runtime.atlasConfigured} />
											<span>Restaurează Atlas</span>
										</label>
									</div>
									<div>
										<label for={`confirm-${set.name}`} class="mb-1 block text-sm text-text-muted">
											Confirmă tastând numele backup-ului: <code class="rounded bg-bg px-1">{set.name}</code>
										</label>
										<input
											id={`confirm-${set.name}`}
											name="confirm"
											type="text"
											autocomplete="off"
											class="w-full max-w-md rounded-lg border border-bg-alt px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-blue"
											placeholder={set.name}
										/>
									</div>
									<button
										type="submit"
										disabled={busy}
										class="rounded-lg bg-cerry px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cerry-dark disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-blue"
									>
										{busy ? 'Se restaurează…' : 'Restaurează'}
									</button>
								</form>

								<form method="POST" action="?/delete" use:enhance={onEnhance} class="border-t border-bg-alt pt-3">
									<input type="hidden" name="name" value={set.name} />
									<button
										type="submit"
										disabled={busy}
										class="rounded-lg border border-cerry/40 px-3 py-1.5 text-sm font-medium text-cerry transition-colors hover:bg-cerry/5 disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-blue"
										onclick={(e) => { if (!confirm(`Ștergi backup-ul ${set.name}?`)) e.preventDefault(); }}
									>
										Șterge backup-ul
									</button>
								</form>
							</div>
						</details>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="rounded-xl border border-bg-alt bg-white p-5 text-sm text-text-muted">
		<h2 class="text-base font-semibold text-text">Note</h2>
		<ul class="mt-2 list-disc space-y-1 pl-5">
			<li>Un backup util conține <strong>DB + Atlas</strong> din același moment (registrul media din DB pointează la asset IDs Atlas).</li>
			<li>„Shallow” omite renditions Atlas (mai mic); imaginile pot fi regenerate după restore.</li>
			<li>Pentru restore pe serverul de producție, metoda recomandată rămâne scriptul <code class="rounded bg-bg px-1">scripts/atlas-backup.py</code> cu aplicația oprită. UI-ul este util pentru admin/instanțe locale și pentru operații Atlas.</li>
			<li>Backup-urile DB locale nu se aplică Turso remote; folosește uneltele Turso pentru remote.</li>
			<li>Restaurarea DB este refuzată dacă schema din backup diferă de cea a aplicației; migrează backup-ul cu uneltele potrivite înainte.</li>
		</ul>
	</section>
</div>
