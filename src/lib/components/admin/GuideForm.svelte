<script lang="ts">
	import { goto } from '$app/navigation';
	import EditorJsEditor from './EditorJsEditor.svelte';
	import MediaLibrary from './MediaLibrary.svelte';
	import ProjectPicker from './ProjectPicker.svelte';
	import { slugify } from '$lib/utils/slugify';
	import { resurseCategorii } from '$lib/data/resurse';

	interface PageData {
		id?: number;
		slug: string;
		title: string;
		content: string;
		description: string;
		image: string | null;
		categorie: string | null;
		volatility: 'timeless' | 'volatile' | 'critical' | null;
		menuOrder: number;
		status: 'draft' | 'published';
	}

	interface Props {
		page?: PageData;
	}

	let { page }: Props = $props();

	const isNew = $derived(!page?.id);

	// svelte-ignore state_referenced_locally — one-time init din datele paginii
	let title = $state(page?.title ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele paginii
	let slug = $state(page?.slug ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele paginii
	let slugTouched = $state(!!page?.slug);
	// svelte-ignore state_referenced_locally — one-time init din datele paginii
	let content = $state(page?.content ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele paginii
	let description = $state(page?.description ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele paginii
	let image = $state(page?.image ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele paginii
	let categorie = $state(page?.categorie ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele paginii
	let volatility = $state(page?.volatility ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele paginii
	let menuOrder = $state(page?.menuOrder ?? 0);
	// svelte-ignore state_referenced_locally — one-time init din datele paginii
	let status = $state<'draft' | 'published'>(page?.status ?? 'draft');

	let saving = $state(false);
	let error = $state('');
	let saved = $state(false);
	let mediaModalOpen = $state(false);
	let pendingPick: ((url: string, alt?: string) => void) | undefined;
	let selectedProjects = $state<string[]>([]);

	const categorieLabel = $derived(
		(categorie: string) =>
			resurseCategorii.find((c) => c.id === categorie)?.label ?? 'Fără categorie'
	);

	const slugPreview = $derived(slugTouched ? slug : slugify(title));

	async function uploadImage(file: File): Promise<string> {
		const form = new FormData();
		form.append('file', file);
		const resp = await fetch('/api/admin/media', { method: 'POST', body: form });
		if (!resp.ok) {
			const data = (await resp.json().catch(() => ({}))) as { error?: string };
			throw new Error(data.error ?? 'Upload eșuat');
		}
		const row = (await resp.json()) as { url: string };
		return row.url;
	}

	function pickFromLibrary(insert: (url: string, alt?: string) => void) {
		pendingPick = insert;
		mediaModalOpen = true;
	}

	function onPickFromLibrary(item: { url: string; alt: string }) {
		pendingPick?.(item.url, item.alt);
		pendingPick = undefined;
		mediaModalOpen = false;
	}

	$effect(() => {
		if (!mediaModalOpen) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') mediaModalOpen = false;
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	});

	async function save() {
		error = '';
		saved = false;
		if (!title.trim()) {
			error = 'Titlul este obligatoriu.';
			return;
		}
		saving = true;
		try {
			const body = {
				title: title.trim(),
				slug: slugPreview,
				content,
				description,
				image: image || null,
				categorie: categorie || null,
				volatility: volatility || null,
				menuOrder,
				status
			};
			const resp = isNew
				? await fetch('/api/admin/content/pages', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					})
				: await fetch(`/api/admin/content/pages/${page!.id}`, {
						method: 'PUT',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					});

			if (!resp.ok) {
				const data = (await resp.json().catch(() => ({}))) as { error?: string };
				error = data.error ?? `Salvarea a eșuat (${resp.status}).`;
				return;
			}

			const row = (await resp.json()) as { id: number; slug: string };

			// sincronizează legăturile cu proiectele (folosește slug-ul final din răspuns)
			await fetch('/api/admin/content/links', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					contentType: 'page',
					contentSlug: row.slug,
					projectSlugs: selectedProjects
				})
			});

			if (isNew) {
				await goto(`/admin/ghiduri/${row.id}`, { replaceState: true });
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
	aria-label={isNew ? 'Formular ghid nou' : 'Formular editare ghid'}
>
	{#if error}
		<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{error}</p>
	{/if}
	{#if saved}
		<p class="rounded-lg bg-blue/10 px-4 py-3 text-sm text-blue" role="status">
			Salvat ✓
		</p>
	{/if}

	<div class="grid gap-6 lg:grid-cols-3">
		<div class="space-y-5 lg:col-span-2">
			<div>
				<label for="guide-title" class="mb-1.5 block text-sm font-medium text-text">Titlu</label>
				<input
					id="guide-title"
					type="text"
					bind:value={title}
					required
					class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-base font-medium focus:border-oxford focus:outline-2 focus:outline-oxford"
					placeholder="Titlul ghidului"
				/>
			</div>

			<div>
				<label for="guide-description" class="mb-1.5 block text-sm font-medium text-text">
					Rezumat (opțional)
				</label>
				<textarea
					id="guide-description"
					bind:value={description}
					rows="3"
					class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					placeholder="Scurtă descriere, afișată în liste, carduri și social media"
				></textarea>
			</div>

			<div>
				<span class="mb-1.5 block text-sm font-medium text-text">Conținut</span>
				<EditorJsEditor bind:html={content} uploadImage={uploadImage} pickImage={pickFromLibrary} />
			</div>
		</div>

		<div class="space-y-5">
			<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
				<div>
					<label for="guide-categorie" class="mb-1.5 block text-sm font-medium text-text">Categorie</label>
					<select
						id="guide-categorie"
						bind:value={categorie}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					>
						<option value="">Fără categorie</option>
						{#each resurseCategorii as cat}
							<option value={cat.id}>{cat.label}</option>
						{/each}
					</select>
					<p class="mt-1 text-xs text-text-muted">Găsită la {categorieLabel(categorie)}</p>
				</div>

				<div>
					<label for="guide-volatility" class="mb-1.5 block text-sm font-medium text-text">
						Volatilitate
					</label>
					<select
						id="guide-volatility"
						bind:value={volatility}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					>
						<option value="">Fără etichetă de actualizare</option>
						<option value="timeless">Permanent</option>
						<option value="volatile">Se actualizează</option>
						<option value="critical">Necesită verificare frecventă</option>
					</select>
				</div>

				<div>
					<label for="guide-status" class="mb-1.5 block text-sm font-medium text-text">Stare</label>
					<select
						id="guide-status"
						bind:value={status}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					>
						<option value="draft">Schiță</option>
						<option value="published">Publicat</option>
					</select>
				</div>

				<div>
					<label for="guide-menuorder" class="mb-1.5 block text-sm font-medium text-text">
						Ordine în listă
					</label>
					<input
						id="guide-menuorder"
						type="number"
						min="0"
						step="1"
						bind:value={menuOrder}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					/>
				</div>

				<div>
					<label for="guide-slug" class="mb-1.5 block text-sm font-medium text-text">Slug (URL)</label>
					<input
						id="guide-slug"
						type="text"
						bind:value={slug}
						oninput={() => (slugTouched = true)}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 font-mono text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
						placeholder={slugPreview || 'se generează din titlu'}
					/>
				</div>

				<div aria-hidden="true" class="border-t border-bg-alt"></div>

				<div class="rounded-xl border border-bg-alt bg-bg p-3">
					<ProjectPicker contentType="page" contentSlug={page?.slug ?? ''} bind:selected={selectedProjects} />
				</div>

				<div class="flex flex-wrap gap-2">
					<a
						href="/admin/ghiduri"
						class="flex-1 rounded-lg border border-cerry/40 bg-white px-4 py-2 text-sm font-medium text-cerry no-underline transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
					>
						Anulează
					</a>
				</div>

				<button
					type="submit"
					disabled={saving}
					class="w-full rounded-lg bg-oxford px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
				>
					{saving ? 'Se salvează…' : isNew ? 'Creează ghidul' : 'Salvează modificările'}
				</button>
			</div>

			<div class="space-y-3 rounded-xl border border-bg-alt bg-white p-4">
				<p class="text-sm font-medium text-text">Imagine</p>
				{#if image}
					<img
						src={image}
						alt=""
						class="aspect-video w-full rounded-lg object-cover bg-bg-alt"
					/>
					<button
						type="button"
						class="text-xs font-medium text-cerry hover:underline focus-visible:ring-2 focus-visible:ring-blue"
						onclick={() => (image = '')}
					>
						Scoate imaginea
					</button>
				{:else}
					<MediaLibrary imageOnly onPick={(item) => (image = item.url)} />
				{/if}
			</div>
		</div>
	</div>
</form>

{#if mediaModalOpen}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Alege imagine din bibliotecă"
		tabindex="-1"
	>
		<div class="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-5">
			<div class="mb-4 flex items-center justify-between gap-4">
				<h2 class="text-lg font-semibold text-text">Alege o imagine din bibliotecă</h2>
				<button
					type="button"
					class="rounded-lg px-3 py-1.5 text-xl font-semibold leading-none text-text-muted hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
					aria-label="Închide"
					onclick={() => (mediaModalOpen = false)}
				>
					×
				</button>
			</div>
			<MediaLibrary imageOnly onPick={onPickFromLibrary} />
		</div>
	</div>
{/if}