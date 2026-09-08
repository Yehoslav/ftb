<script lang="ts">
	import { goto } from '$app/navigation';
	import EditorJsEditor from './EditorJsEditor.svelte';
	import MediaLibrary from './MediaLibrary.svelte';
	import ProjectPicker from './ProjectPicker.svelte';
	import { slugify } from '$lib/utils/slugify';

	interface PostData {
		id?: number;
		slug: string;
		title: string;
		content: string;
		excerpt: string;
		status: 'draft' | 'published';
		category: string;
		featuredImageUrl: string | null;
		featuredImageAlt: string | null;
		date: string;
	}

	interface Props {
		post?: PostData;
	}

	let { post }: Props = $props();

	const isNew = $derived(!post?.id);

	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let title = $state(post?.title ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let slug = $state(post?.slug ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let slugTouched = $state(!!post?.slug);
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let content = $state(post?.content ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let excerpt = $state(post?.excerpt ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let status = $state<'draft' | 'published'>(post?.status ?? 'draft');
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let category = $state(post?.category ?? 'actualitati');
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let featuredImageUrl = $state(post?.featuredImageUrl ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let featuredImageAlt = $state(post?.featuredImageAlt ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let date = $state(post?.date ?? toLocalInput(new Date()));

	let saving = $state(false);
	let error = $state('');
	let saved = $state(false);
	let previewing = $state(false);
	let mediaModalOpen = $state(false);
	let pendingInsert: ((url: string, alt?: string) => void) | undefined;
	let selectedProjects = $state<string[]>([]);

	function toLocalInput(d: Date): string {
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}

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
		pendingInsert = insert;
		mediaModalOpen = true;
	}

	function onPickFromLibrary(item: { url: string; alt: string }) {
		pendingInsert?.(item.url, item.alt);
		pendingInsert = undefined;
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
				excerpt,
				status,
				category,
				featuredImageUrl: featuredImageUrl || null,
				featuredImageAlt: featuredImageAlt || null,
				date: new Date(date).toISOString()
			};
			const resp = isNew
				? await fetch('/api/admin/content/posts', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					})
				: await fetch(`/api/admin/content/posts/${post!.id}`, {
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
					contentType: 'post',
					contentSlug: row.slug,
					projectSlugs: selectedProjects
				})
			});

			if (isNew) {
				await goto(`/admin/postari/${row.id}`, { replaceState: true });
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
	async function preview() {
		if (previewing) return;
		previewing = true;
		error = '';
		try {
			const titlu = title.trim() || 'Fără titlu';
			const body = {
				slug: slugPreview || slugify(titlu),
				title: titlu,
				content,
				excerpt,
				status,
				category,
				featuredImageUrl: featuredImageUrl || null,
				featuredImageAlt: featuredImageAlt || null,
				date: new Date(date).toISOString(),
				from: post?.id
			};
			const resp = await fetch('/api/admin/preview', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			if (!resp.ok) {
				const data = (await resp.json().catch(() => ({}))) as { error?: string };
				error = data.error ?? `Previzualizarea a eșuat (${resp.status}).`;
				return;
			}
			const { url } = (await resp.json()) as { url: string };
			window.open(url, '_blank', 'noopener');
		} catch (err) {
			error = err instanceof Error ? err.message : 'Eroare la previzualizare.';
		} finally {
			previewing = false;
		}
	}
</script>

<form
	onsubmit={(e) => {
		e.preventDefault();
		save();
	}}
	class="space-y-6"
	aria-label={isNew ? 'Formular articol nou' : 'Formular editare articol'}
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
				<label for="post-title" class="mb-1.5 block text-sm font-medium text-text">Titlu</label>
				<input
					id="post-title"
					type="text"
					bind:value={title}
					required
					class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-base font-medium focus:border-oxford focus:outline-2 focus:outline-oxford"
					placeholder="Titlul articolului"
				/>
			</div>

			<div>
				<label for="post-excerpt" class="mb-1.5 block text-sm font-medium text-text">
					Rezumat (opțional)
				</label>
				<textarea
					id="post-excerpt"
					bind:value={excerpt}
					rows="3"
					class="w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					placeholder="Scurtă descriere, afișată în liste și social media"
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
					<label for="post-status" class="mb-1.5 block text-sm font-medium text-text">Stare</label>
					<select
						id="post-status"
						bind:value={status}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					>
						<option value="draft">Schiță</option>
						<option value="published">Publicat</option>
					</select>
				</div>

				<div>
					<label for="post-date" class="mb-1.5 block text-sm font-medium text-text">Data publicării</label>
					<input
						id="post-date"
						type="datetime-local"
						bind:value={date}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					/>
				</div>

				<div>
					<label for="post-category" class="mb-1.5 block text-sm font-medium text-text">Categorie</label>
					<select
						id="post-category"
						bind:value={category}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
					>
						<option value="actualitati">Actualități</option>
					</select>
				</div>

				<div>
					<label for="post-slug" class="mb-1.5 block text-sm font-medium text-text">Slug (URL)</label>
					<input
						id="post-slug"
						type="text"
						bind:value={slug}
						oninput={() => (slugTouched = true)}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 font-mono text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
						placeholder={slugPreview || 'se generează din titlu'}
				/>
			</div>

			<div aria-hidden="true" class="border-t border-bg-alt"></div>

			<div class="rounded-xl border border-bg-alt bg-bg p-3">
				<ProjectPicker contentType="post" contentSlug={post?.slug ?? ''} bind:selected={selectedProjects} />
			</div>

			<div aria-hidden="true" class="border-t border-bg-alt"></div>

			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					disabled={previewing}
					onclick={preview}
					class="flex-1 rounded-lg border border-bg-alt bg-white px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
				>
					{previewing ? 'Se deschide…' : 'Previzualizează'}
				</button>
				<a
					href="/admin/postari"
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
				{saving ? 'Se salvează…' : isNew ? 'Creează articolul' : 'Salvează modificările'}
			</button>
		</div>

		<div class="space-y-3 rounded-xl border border-bg-alt bg-white p-4">
				<p class="text-sm font-medium text-text">Imagine principală</p>
				{#if featuredImageUrl}
					<img
						src={featuredImageUrl}
						alt={featuredImageAlt}
						class="aspect-video w-full rounded-lg object-cover"
					/>
					<button
						type="button"
						class="text-xs font-medium text-cerry hover:underline focus-visible:ring-2 focus-visible:ring-blue"
						onclick={() => (featuredImageUrl = '')}
					>
						Scoate imaginea
					</button>
				{:else}
				<MediaLibrary
					imageOnly
					onPick={(item) => {
						featuredImageUrl = item.url;
						if (!featuredImageAlt) featuredImageAlt = item.alt;
					}}
				/>
				{/if}
				{#if featuredImageUrl}
					<div>
						<label for="post-image-alt" class="mb-1.5 block text-sm font-medium text-text">
							Text alternativ
						</label>
						<input
							id="post-image-alt"
							type="text"
							bind:value={featuredImageAlt}
							class="w-full rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
						/>
					</div>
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
