<script lang="ts">
	import { goto } from '$app/navigation';
	import { portal } from '$lib/actions/portal';
	import {
		ArrowLeft,
		Eye,
		Pencil,
		Save,
		X
	} from '@lucide/svelte';
	import ActionMenu from './ActionMenu.svelte';
	import EditorJsEditor from './EditorJsEditor.svelte';
	import ImagePicker from './ImagePicker.svelte';
	import MediaLibrary from './MediaLibrary.svelte';
	import PersonPicker from './PersonPicker.svelte';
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
		featuredImageWidth?: number | null;
		featuredImageHeight?: number | null;
		authorPersonId?: number | null;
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
	let featuredImageWidth = $state<number | null>(post?.featuredImageWidth ?? null);
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let featuredImageHeight = $state<number | null>(post?.featuredImageHeight ?? null);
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
	// svelte-ignore state_referenced_locally — one-time init din datele articolului
	let selectedAuthor = $state<number | null>(post?.authorPersonId ?? null);
	let editingSlug = $state(false);
	let editingDate = $state(false);

	const dateFormatter = new Intl.DateTimeFormat('ro-RO', {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	function formatDateTime(value: string): string {
		const parsed = new Date(value);
		return Number.isNaN(parsed.getTime()) ? value : dateFormatter.format(parsed);
	}

	function toLocalInput(d: Date): string {
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}

	const slugPreview = $derived(slugTouched ? slug : slugify(title));

	async function uploadImage(file: File): Promise<string> {
		const form = new FormData();
		form.append('file', file);
		form.append('context', 'articol');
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
				featuredImageWidth,
				featuredImageHeight,
				authorPersonId: selectedAuthor,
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
				featuredImageWidth,
				featuredImageHeight,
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
	class="pb-16"
	aria-label={isNew ? 'Formular articol nou' : 'Formular editare articol'}
>
	<header
		class="sticky top-0 z-30 -mx-6 -mt-6 mb-6 border-b border-bg-alt bg-bg/95 px-6 py-3 backdrop-blur lg:-mx-10 lg:-mt-10 lg:px-10"
	>
		<div class="flex flex-wrap items-center gap-3">
			<div class="min-w-0 flex-1">
				<a
					href="/admin/postari"
					class="inline-flex items-center gap-1 text-xs font-medium text-text-muted no-underline hover:text-oxford focus-visible:ring-2 focus-visible:ring-blue"
				>
					<ArrowLeft class="h-3.5 w-3.5" aria-hidden="true" />
					Noutăți
				</a>
				<input
					id="post-title"
					type="text"
					bind:value={title}
					onkeydown={(e) => {
						if (e.key === 'Enter') e.preventDefault();
					}}
					required
					placeholder="Titlu fără nume"
					aria-label="Titlu"
					class="mt-0.5 w-full border-0 bg-transparent p-0 text-2xl font-bold text-oxford placeholder:text-text-muted focus:outline-none focus-visible:ring-0"
				/>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<label for="post-status" class="sr-only">Stare</label>
				<select
					id="post-status"
					bind:value={status}
					class="rounded-full border border-bg-alt bg-white px-2.5 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-blue {status ===
					'published'
						? 'text-blue'
						: 'text-text-muted'}"
				>
					<option value="draft">Schiță</option>
					<option value="published">Publicat</option>
				</select>
				{#if saved}
					<span class="text-xs font-medium text-blue" role="status">Salvat</span>
				{/if}
				<button
					type="submit"
					disabled={saving}
					class="inline-flex items-center gap-2 rounded-lg bg-oxford px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
				>
					<Save class="h-4 w-4" aria-hidden="true" />
					{saving ? 'Se salvează…' : isNew ? 'Creează' : 'Salvează'}
				</button>
				<ActionMenu
					align="right"
					menuClass="w-52"
					triggerClass="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-bg-alt bg-white text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
				>
					{#snippet trigger()}
						<Pencil class="h-4 w-4" aria-hidden="true" />
					{/snippet}
					<button
						type="button"
						role="menuitem"
						class="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
						disabled={previewing}
						onclick={preview}
					>
						<Eye class="h-4 w-4" aria-hidden="true" />
						{previewing ? 'Se deschide…' : 'Previzualizează'}
					</button>
					<a
						href="/admin/postari"
						role="menuitem"
						class="flex items-center gap-2 rounded px-3 py-2 text-sm text-cerry no-underline hover:bg-cerry/5 focus-visible:ring-2 focus-visible:ring-blue"
					>
						<X class="h-4 w-4" aria-hidden="true" />
						Anulează
					</a>
				</ActionMenu>
			</div>
		</div>

		{#if error}
			<p class="mt-2 rounded-lg bg-cerry/10 px-3 py-2 text-sm text-cerry" role="alert">
				{error}
			</p>
		{/if}
	</header>

	<div class="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_20rem]">
		<div class="min-w-0">
			<EditorJsEditor bind:html={content} uploadImage={uploadImage} pickImage={pickFromLibrary} />
		</div>

		<aside
			class="self-start overflow-hidden rounded-xl border border-bg-alt bg-white lg:sticky lg:top-24 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto"
			aria-label="Proprietăți articol"
		>
			<section class="px-4 py-3.5">
				<p class="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
					Autor
				</p>
				<div class="mt-2">
					<PersonPicker bind:selectedId={selectedAuthor} label="" />
				</div>
			</section>

			<section class="border-t border-bg-alt px-4 py-3.5">
				<p class="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
					Copertă
				</p>
				<div class="mt-2">
					<ImagePicker
						bind:url={featuredImageUrl}
						bind:width={featuredImageWidth}
						bind:height={featuredImageHeight}
						showAlt={false}
						uploadContext="coperta"
						emptyLabel="Alege o copertă…"
					/>
				</div>
			</section>

			<section class="border-t border-bg-alt px-4 py-3.5">
				<label for="post-excerpt" class="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
					Rezumat
				</label>
				<textarea
					id="post-excerpt"
					bind:value={excerpt}
					rows="4"
					placeholder="Scurtă descriere, afișată în liste și social media"
					class="mt-2 w-full resize-y rounded-lg border border-bg-alt px-2.5 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				></textarea>
			</section>

			<section class="border-t border-bg-alt px-4 py-3.5">
				<label for="post-category" class="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
					Categorie
				</label>
				<select
					id="post-category"
					bind:value={category}
					class="mt-2 w-full rounded-lg border border-bg-alt bg-white px-2.5 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
				>
					<option value="actualitati">Actualități</option>
				</select>
			</section>

			<section class="border-t border-bg-alt px-4 py-3.5">
				<div class="flex items-center justify-between gap-2">
					<p class="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Slug</p>
					{#if !editingSlug}
						<button
							type="button"
							class="rounded p-1 text-text-muted transition-colors hover:bg-bg-alt hover:text-oxford focus-visible:ring-2 focus-visible:ring-blue"
							aria-label="Editează slug-ul"
							onclick={() => (editingSlug = true)}
						>
							<Pencil class="h-3.5 w-3.5" aria-hidden="true" />
						</button>
					{/if}
				</div>
				{#if editingSlug}
					<div
						class="mt-2 flex items-center rounded-lg border border-bg-alt px-2.5 py-2 focus-within:border-oxford focus-within:outline-2 focus-within:outline-oxford"
					>
						<span class="shrink-0 font-mono text-xs text-text-muted" aria-hidden="true">
							/noutati/
						</span>
						<input
							id="post-slug"
							type="text"
							bind:value={slug}
							oninput={() => (slugTouched = true)}
							onkeydown={(e) => {
								if (e.key === 'Enter') {
									e.preventDefault();
									editingSlug = false;
								}
							}}
							placeholder={slugPreview || 'se generează din titlu'}
							aria-label="Slug"
							class="min-w-0 flex-1 border-0 bg-transparent p-0 font-mono text-xs focus:outline-none"
						/>
					</div>
					<button
						type="button"
						class="mt-1.5 text-xs font-medium text-oxford underline focus-visible:ring-2 focus-visible:ring-blue"
						onclick={() => (editingSlug = false)}
					>
						Gata
					</button>
				{:else}
					<p class="mt-1 break-all font-mono text-xs text-text">
						/noutati/{slugPreview || 'se-generează-din-titlu'}
					</p>
				{/if}
			</section>

			<section class="border-t border-bg-alt px-4 py-3.5">
				<div class="flex items-center justify-between gap-2">
					<p class="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
						Data publicării
					</p>
					{#if !editingDate}
						<button
							type="button"
							class="rounded p-1 text-text-muted transition-colors hover:bg-bg-alt hover:text-oxford focus-visible:ring-2 focus-visible:ring-blue"
							aria-label="Editează data publicării"
							onclick={() => (editingDate = true)}
						>
							<Pencil class="h-3.5 w-3.5" aria-hidden="true" />
						</button>
					{/if}
				</div>
				{#if editingDate}
					<input
						id="post-date"
						type="datetime-local"
						bind:value={date}
						class="mt-2 w-full rounded-lg border border-bg-alt px-2.5 py-2 text-xs focus:border-oxford focus:outline-2 focus:outline-oxford"
					/>
					<button
						type="button"
						class="mt-1.5 text-xs font-medium text-oxford underline focus-visible:ring-2 focus-visible:ring-blue"
						onclick={() => (editingDate = false)}
					>
						Gata
					</button>
				{:else}
					<p class="mt-1 text-sm text-text">{formatDateTime(date)}</p>
				{/if}
			</section>
		</aside>
	</div>
</form>
{#if mediaModalOpen}
	<div
		use:portal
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
			<MediaLibrary imageOnly uploadContext="articol" onPick={onPickFromLibrary} />
		</div>
	</div>
{/if}
