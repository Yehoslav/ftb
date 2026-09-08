<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import GalleryPicker from './GalleryPicker.svelte';
	import ImagePicker from './ImagePicker.svelte';
	import LabelValueListEditor from './LabelValueListEditor.svelte';
	import StringListEditor from './StringListEditor.svelte';
	import { slugify } from '$lib/utils/slugify';

	interface ProjectData {
		id?: number;
		slug: string;
		type: 'hub' | 'edition';
		titlu: string;
		categorie: 'anuale' | 'singulare' | null;
		descriere: string;
		imagine: string | null;
		culoare: string | null;
		domenii: string[];
		website: string | null;
		proiectSlug: string | null;
		proiectParinteSlug: string | null;
		an: number | null;
		perioada: string | null;
		finantator: string | null;
		activitati: string[];
		beneficiari: string | null;
		voluntari: string | null;
		parteneri: string | null;
		galerie: string[];
		statistici: Array<{ label: string; value: string }>;
		materiale: Array<{ label: string; url: string }>;
		stare: 'planificat' | 'in-desfasurare' | 'finalizat' | null;
		registrationUrl: string | null;
		status: 'draft' | 'published';
	}

	interface Props {
		project?: ProjectData;
	}

	let { project }: Props = $props();

	const isNew = $derived(!project?.id);

	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let type = $state<'hub' | 'edition'>(project?.type ?? 'hub');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let titlu = $state(project?.titlu ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let slug = $state(project?.slug ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let slugTouched = $state(!!project?.slug);
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let categorie = $state<'anuale' | 'singulare'>(project?.categorie ?? 'anuale');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let descriere = $state(project?.descriere ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let imagine = $state(project?.imagine ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let culoare = $state(project?.culoare ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let domeniiText = $state((project?.domenii ?? []).join(', '));
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let website = $state(project?.website ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let proiectSlug = $state(project?.proiectSlug ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let proiectParinteSlug = $state(project?.proiectParinteSlug ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let an = $state<number | null>(project?.an ?? new Date().getFullYear());
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let perioada = $state(project?.perioada ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let finantator = $state(project?.finantator ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let activitati = $state<string[]>(project?.activitati ?? []);
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let beneficiari = $state(project?.beneficiari ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let voluntari = $state(project?.voluntari ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let parteneri = $state(project?.parteneri ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let galerie = $state<string[]>(project?.galerie ?? []);
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let statistici = $state<Array<{ label: string; value: string }>>(
		project?.statistici ?? []
	);
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let materiale = $state<Array<{ label: string; value: string }>>(
		(project?.materiale ?? []).map((m) => ({ label: m.label, value: m.url }))
	);
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let stare = $state<'planificat' | 'in-desfasurare' | 'finalizat'>(
		project?.stare ?? 'planificat'
	);
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let registrationUrl = $state(project?.registrationUrl ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele proiectului
	let status = $state<'draft' | 'published'>(project?.status ?? 'published');

	let huburi: Array<{ slug: string; titlu: string }> = $state([]);
	let saving = $state(false);
	let error = $state('');
	let saved = $state(false);

	const slugPreview = $derived(slugTouched ? slug : slugify(titlu));

	const inputClass =
		'w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford';

	onMount(async () => {
		const resp = await fetch('/api/admin/content/projects?limit=100');
		if (!resp.ok) return;
		const res = (await resp.json()) as {
			items: Array<{ slug: string; titlu: string; type: string }>;
		};
		huburi = res.items
			.filter((p) => p.type === 'hub' && p.slug !== project?.slug)
			.map((p) => ({ slug: p.slug, titlu: p.titlu }));
	});

	const clean = (v: string) => v.trim() || null;

	async function save() {
		error = '';
		saved = false;
		if (!titlu.trim()) {
			error = 'Titlul este obligatoriu.';
			return;
		}
		saving = true;
		try {
			const domenii = domeniiText
				.split(',')
				.map((d) => d.trim())
				.filter(Boolean);

			const body: Record<string, unknown> = {
				type,
				titlu: titlu.trim(),
				slug: slugPreview,
				descriere,
				imagine: imagine || null,
				culoare: clean(culoare),
				domenii,
				website: clean(website),
				registrationUrl: clean(registrationUrl),
				status
			};

			if (type === 'hub') {
				body.categorie = categorie;
				body.proiectParinteSlug = clean(proiectParinteSlug);
			} else {
				body.proiectSlug = clean(proiectSlug);
				body.an = an;
				body.perioada = clean(perioada);
				body.finantator = clean(finantator);
				body.activitati = activitati.map((a) => a.trim()).filter(Boolean);
				body.beneficiari = clean(beneficiari);
				body.voluntari = clean(voluntari);
				body.parteneri = clean(parteneri);
				body.galerie = galerie.map((g) => g.trim()).filter(Boolean);
				body.statistici = statistici
					.filter((s) => s.label.trim() && s.value.trim())
					.map((s) => ({ label: s.label.trim(), value: s.value.trim() }));
				body.materiale = materiale
					.filter((m) => m.label.trim() && m.value.trim())
					.map((m) => ({ label: m.label.trim(), url: m.value.trim() }));
				body.stare = stare;
			}

			const resp = isNew
				? await fetch('/api/admin/content/projects', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					})
				: await fetch(`/api/admin/content/projects/${project!.id}`, {
						method: 'PUT',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					});

			if (!resp.ok) {
				const data = (await resp.json().catch(() => ({}))) as { error?: string; issues?: unknown };
				error = data.error ?? (data.issues ? 'Date invalide.' : `Salvarea a eșuat (${resp.status}).`);
				return;
			}

			const row = (await resp.json()) as { id: number };
			if (isNew) {
				await goto(`/admin/proiecte/${row.id}`, { replaceState: true });
			} else {
				saved = true;
				setTimeout(() => (saved = false), 2500);
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Eroare la salvare.';
		} finally {
			saving = false;
		}
	}
</script>

<form
	onsubmit={(e) => {
		e.preventDefault();
		save();
	}}
	class="space-y-6"
	aria-label={isNew ? 'Formular proiect nou' : 'Formular editare proiect'}
>
	{#if error}
		<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{error}</p>
	{/if}
	{#if saved}
		<p class="rounded-lg bg-blue/10 px-4 py-3 text-sm text-blue" role="status">Salvat ✓</p>
	{/if}

	<div class="grid gap-6 lg:grid-cols-3">
		<div class="space-y-5 lg:col-span-2">
			<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<label for="proj-type" class="mb-1.5 block text-sm font-medium text-text">Tip</label>
						<select id="proj-type" bind:value={type} class={inputClass}>
							<option value="hub">Proiect (hub)</option>
							<option value="edition">Ediție</option>
						</select>
					</div>
					{#if type === 'hub'}
						<div>
							<label for="proj-categorie" class="mb-1.5 block text-sm font-medium text-text">Categorie</label>
							<select id="proj-categorie" bind:value={categorie} class={inputClass}>
								<option value="anuale">Anual</option>
								<option value="singulare">Singular</option>
							</select>
						</div>
					{:else}
						<div>
							<label for="proj-an" class="mb-1.5 block text-sm font-medium text-text">An</label>
							<input id="proj-an" type="number" bind:value={an} min="2000" max="2100" step="1" class={inputClass} />
						</div>
					{/if}
				</div>

				<div>
					<label for="proj-titlu" class="mb-1.5 block text-sm font-medium text-text">Titlu</label>
					<input
						id="proj-titlu"
						type="text"
						bind:value={titlu}
						required
						class={inputClass}
						placeholder="Titlul proiectului"
					/>
				</div>

				<div>
					<label for="proj-descriere" class="mb-1.5 block text-sm font-medium text-text">Descriere</label>
					<textarea
						id="proj-descriere"
						bind:value={descriere}
						rows="4"
						class={inputClass}
						placeholder="Descrierea proiectului"
					></textarea>
				</div>

				{#if type === 'hub'}
					<div>
						<label for="proj-domenii" class="mb-1.5 block text-sm font-medium text-text">
							Domenii (separate prin virgulă)
						</label>
						<input
							id="proj-domenii"
							type="text"
							bind:value={domeniiText}
							class={inputClass}
							placeholder="educație, tineret, civic"
						/>
					</div>
				{/if}
			</div>

			{#if type === 'edition'}
				<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
					<div class="grid gap-4 sm:grid-cols-2">
						<div>
							<label for="proj-perioada" class="mb-1.5 block text-sm font-medium text-text">Perioadă</label>
							<input id="proj-perioada" type="text" bind:value={perioada} class={inputClass} placeholder="Mai — Octombrie 2026" />
						</div>
						<div>
							<label for="proj-stare" class="mb-1.5 block text-sm font-medium text-text">Stare</label>
							<select id="proj-stare" bind:value={stare} class={inputClass}>
								<option value="planificat">Planificat</option>
								<option value="in-desfasurare">În desfășurare</option>
								<option value="finalizat">Finalizat</option>
							</select>
						</div>
					</div>

					<div>
						<span class="mb-1.5 block text-sm font-medium text-text">Activități</span>
						<StringListEditor
							bind:items={activitati}
							placeholder="Descrierea activității"
							addLabel="+ Adaugă activitate"
						/>
					</div>

					<LabelValueListEditor
						label="Statistici"
						items={statistici}
						labelPlaceholder="Etichetă (e.g. Voluntari implicați)"
						valuePlaceholder="Valoare (e.g. peste 300 de persoane)"
						addLabel="+ Adaugă statistică"
					/>

					<LabelValueListEditor
						label="Materiale"
						items={materiale}
						labelPlaceholder="Etichetă (e.g. Broșură)"
						valuePlaceholder="https://…"
						valueType="url"
						addLabel="+ Adaugă material"
					/>

					<GalleryPicker bind:items={galerie} label="Galerie" />
				</div>

				<div class="grid gap-4 rounded-xl border border-bg-alt bg-white p-4 sm:grid-cols-3">
					<div>
						<label for="proj-beneficiari" class="mb-1.5 block text-sm font-medium text-text">Beneficiari</label>
						<input id="proj-beneficiari" type="text" bind:value={beneficiari} class={inputClass} />
					</div>
					<div>
						<label for="proj-voluntari" class="mb-1.5 block text-sm font-medium text-text">Voluntari</label>
						<input id="proj-voluntari" type="text" bind:value={voluntari} class={inputClass} />
					</div>
					<div>
						<label for="proj-parteneri" class="mb-1.5 block text-sm font-medium text-text">Parteneri</label>
						<input id="proj-parteneri" type="text" bind:value={parteneri} class={inputClass} />
					</div>
					<div class="sm:col-span-3">
						<label for="proj-finantator" class="mb-1.5 block text-sm font-medium text-text">Finanțator</label>
						<input id="proj-finantator" type="text" bind:value={finantator} class={inputClass} />
					</div>
				</div>
			{/if}
		</div>

		<div class="space-y-5">
			<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
				<div>
					<label for="proj-status" class="mb-1.5 block text-sm font-medium text-text">Stare publicare</label>
					<select id="proj-status" bind:value={status} class={inputClass}>
						<option value="draft">Schiță</option>
						<option value="published">Publicat</option>
					</select>
				</div>

				{#if type === 'edition'}
					<div>
						<label for="proj-parinte" class="mb-1.5 block text-sm font-medium text-text">Proiect părinte</label>
						<select id="proj-parinte" bind:value={proiectSlug} class={inputClass}>
							<option value="">— alege proiectul —</option>
							{#each huburi as hub}
								<option value={hub.slug}>{hub.titlu}</option>
							{/each}
						</select>
					</div>
				{:else}
					<div>
						<label for="proj-subparinte" class="mb-1.5 block text-sm font-medium text-text">
							Proiect părinte (subproiect)
						</label>
						<select id="proj-subparinte" bind:value={proiectParinteSlug} class={inputClass}>
							<option value="">— fără părinte —</option>
							{#each huburi as hub}
								<option value={hub.slug}>{hub.titlu}</option>
							{/each}
						</select>
					</div>
				{/if}

				<div>
					<label for="proj-slug" class="mb-1.5 block text-sm font-medium text-text">Slug (URL)</label>
					<input
						id="proj-slug"
						type="text"
						bind:value={slug}
						oninput={() => (slugTouched = true)}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 font-mono text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
						placeholder={slugPreview || 'se generează din titlu'}
					/>
				</div>

				<div>
					<label for="proj-website" class="mb-1.5 block text-sm font-medium text-text">Website (opțional)</label>
					<input id="proj-website" type="url" bind:value={website} class={inputClass} placeholder="https://…" />
				</div>

				{#if type === 'edition'}
					<div>
						<label for="proj-registration" class="mb-1.5 block text-sm font-medium text-text">
							URL înregistrare (opțional)
						</label>
						<input id="proj-registration" type="url" bind:value={registrationUrl} class={inputClass} placeholder="https://…" />
					</div>
				{/if}
			</div>

			<div class="rounded-xl border border-bg-alt bg-white p-4">
				<ImagePicker bind:url={imagine} label="Imagine" emptyLabel="Alege o imagine…" />
			</div>

			<div class="space-y-2 rounded-xl border border-bg-alt bg-white p-4">
				<label for="proj-culoare" class="block text-sm font-medium text-text">Culoare brand</label>
				<div class="flex items-center gap-2">
					<span
						class="h-9 w-9 shrink-0 rounded-lg border border-bg-alt"
						style={`background: ${culoare || '#ddd'};`}
						aria-hidden="true"
					></span>
					<input
						id="proj-culoare"
						type="text"
						bind:value={culoare}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 font-mono text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
						placeholder="#BA1818"
					/>
				</div>
			</div>

			<div class="flex flex-col gap-2">
				<a
					href="/admin/proiecte"
					class="rounded-lg border border-cerry/40 bg-white px-4 py-2 text-center text-sm font-medium text-cerry no-underline transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
				>
					Anulează
				</a>
				<button
					type="submit"
					disabled={saving}
					class="w-full rounded-lg bg-oxford px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
				>
					{saving ? 'Se salvează…' : isNew ? 'Creează proiectul' : 'Salvează modificările'}
				</button>
			</div>
		</div>
	</div>
</form>