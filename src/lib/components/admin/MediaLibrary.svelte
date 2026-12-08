<script lang="ts">
	import { onMount } from 'svelte';
	import {
		ChevronLeft,
		ChevronRight,
		Copy,
		ExternalLink,
		FileX2,
		Link,
		Pin,
		PinOff,
		Search,
		Trash2,
		Upload,
		X
	} from '@lucide/svelte';
	import { portal } from '$lib/actions/portal';
	import ActionMenu from './ActionMenu.svelte';
	import MediaThumbnail from './MediaThumbnail.svelte';

	interface MediaItem {
        id: number;
        wpId: number | null;
        atlasId?: string | null;
        filename: string;
        url: string;
        alt: string;
        mimeType: string;
        type: string;
        width: number | null;
        height: number | null;
        state?: "active" | "deleted" | "purged" | "missing" | null;
        pinned?: boolean;
    }

    interface Props {
        onPick?: (media: MediaItem) => void;
        onPickMany?: (media: MediaItem[]) => void;
        multiple?: boolean;
        imageOnly?: boolean;
        maxSizeBytes?: number;
        uploadOpen?: boolean;
        showUploadButton?: boolean;
        uploadContext?: string;
    }

    interface TagFacet {
        tag: string;
        kind: "system" | "user";
        count: number;
    }

    const ALLOWED_IMAGE_TYPES = ["image/webp", "image/jpeg", "image/jxl", "image/png"];
    const IMAGE_ACCEPT = ALLOWED_IMAGE_TYPES.join(",");

    let {
        onPick,
        onPickMany,
        multiple = false,
        imageOnly = false,
        maxSizeBytes = 5 * 1024 * 1024,
        uploadOpen = $bindable(false),
        showUploadButton = true,
        uploadContext = "biblioteca"
    }: Props = $props();

    let selected = $state<number[]>([]);

    function toggleSelected(id: number) {
        selected = selected.includes(id)
            ? selected.filter((v) => v !== id)
            : [...selected, id];
    }

    function clearSelection() {
        selected = [];
    }

    // svelte-ignore state_referenced_locally — maxSizeBytes e prop fixă per instanță
    const maxSizeLabel = `${Math.round(maxSizeBytes / 1024 / 1024)} MB`;

    let items = $state<MediaItem[]>([]);
    let loading = $state(true);
    let uploading = $state(false);
    let error = $state("");
    let filter = $state<"all" | "image" | "document" | "video">("all");
    let query = $state("");
    let sort = $state<"newest" | "oldest" | "name" | "name-desc">("newest");
    let selectedTags = $state<string[]>([]);
    let tagFacets = $state<TagFacet[]>([]);
    let page = $state(1);
    let total = $state(0);
    let fileInput = $state<HTMLInputElement>();
    let dragOver = $state(false);
    let trashRetentionDays = $state<number | null>(null);
    let pinningId = $state<number | null>(null);
    let bulkNotice = $state<string | null>(null);
    let bulkBusy = $state(false);
    let searchTimer: ReturnType<typeof setTimeout> | null = null;
    let uploadMessage = $state("");
    let urlValue = $state("");
    let importing = $state(false);
    let closeUploadButton = $state<HTMLButtonElement>();

    const PAGE_SIZE = 24;
    const effectiveFilter = $derived(imageOnly ? "image" : filter);
    const selectedItems = $derived(items.filter((i) => selected.includes(i.id)));
    const pageCount = $derived(Math.max(1, Math.ceil(total / PAGE_SIZE)));
    const currentPage = $derived(Math.min(page, pageCount));
    // Pin and delete belong to the media library itself, not to a picker that
    // an editor opened while writing an article or page.
    const canManage = $derived(!onPick && !onPickMany);

    async function load() {
        loading = true;
        try {
            const params = new URLSearchParams();
            if (effectiveFilter !== "all") params.set("type", effectiveFilter);
            const search = query.trim();
            if (search) params.set("q", search);
            if (selectedTags.length > 0) {
                params.set("tags", selectedTags.join(","));
            }
            params.set("sort", sort);
            params.set("page", String(page));
            params.set("pageSize", String(PAGE_SIZE));

            const resp = await fetch(`/api/admin/media?${params}`);
            if (resp.ok) {
                const data = (await resp.json()) as {
                    items: MediaItem[];
                    total: number;
                    trashRetentionDays: number | null;
                    tags: TagFacet[];
                };
                items = data.items;
                total = data.total;
                trashRetentionDays = data.trashRetentionDays;
                tagFacets = data.tags;
                selected = selected.filter((id) =>
                    items.some((item) => item.id === id)
                );

                const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
                if (page > pages) {
                    page = pages;
                    await load();
                }
            }
        } finally {
            loading = false;
        }
    }

    function setFilter(value: typeof filter) {
        if (filter === value) return;
        filter = value;
        page = 1;
        load();
    }

    function setSort(value: typeof sort) {
        if (sort === value) return;
        sort = value;
        page = 1;
        load();
    }

    function toggleTag(tag: string) {
        selectedTags = selectedTags.includes(tag)
            ? selectedTags.filter((value) => value !== tag)
            : [...selectedTags, tag];
        page = 1;
        load();
    }

    function clearTags() {
        if (selectedTags.length === 0) return;
        selectedTags = [];
        page = 1;
        load();
    }

    function onSearchInput() {
        page = 1;
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            searchTimer = null;
            load();
        }, 250);
    }

    function goToPage(value: number) {
        const next = Math.min(Math.max(1, value), pageCount);
        if (next === page) return;
        page = next;
        load();
    }

    async function upload(files: FileList | File[]) {
        uploadMessage = "";
        uploading = true;
        let uploaded = 0;
        const problems: string[] = [];
        try {
            for (const file of Array.from(files)) {
                if (imageOnly) {
                    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
                        problems.push(
                            `"${file.name}" nu este o imagine permisă. Doar WEBP, JPG, JXL sau PNG.`,
                        );
                        continue;
                    }
                    if (file.size > maxSizeBytes) {
                        problems.push(
                            `"${file.name}" depășește limita de ${maxSizeLabel}.`,
                        );
                        continue;
                    }
                }
                const form = new FormData();
                form.append("file", file);
                form.append("context", uploadContext);
                const resp = await fetch("/api/admin/media", {
                    method: "POST",
                    body: form,
                });
                if (!resp.ok) {
                    const data = (await resp.json().catch(() => ({}))) as {
                        error?: string;
                    };
                    problems.push(
                        data.error ??
                            `Upload eșuat (${resp.status}) pentru ${file.name}`,
                    );
                    continue;
                }
                uploaded += 1;
            }
        } finally {
            uploading = false;
        }

        if (uploaded > 0) await load();
        if (problems.length > 0) {
            uploadMessage = problems.join(" ");
            return;
        }
        if (uploaded > 0) {
            uploadOpen = false;
            bulkNotice = `${uploaded} ${
                uploaded === 1 ? "fișier încărcat" : "fișiere încărcate"
            }.`;
        }
    }

    function openUpload() {
        uploadMessage = "";
        dragOver = false;
        uploadOpen = true;
    }

    function closeUpload() {
        if (uploading || importing) return;
        uploadOpen = false;
        uploadMessage = "";
        urlValue = "";
    }

    $effect(() => {
        if (!uploadOpen) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape" && !uploading && !importing) {
                uploadOpen = false;
                uploadMessage = "";
                urlValue = "";
            }
        };
        document.addEventListener("keydown", onKey);
        closeUploadButton?.focus();
        return () => document.removeEventListener("keydown", onKey);
    });

    async function importFromUrl() {
        const url = urlValue.trim();
        if (!url || importing) return;

        importing = true;
        uploadMessage = "";
        try {
            const resp = await fetch("/api/admin/media/import", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                    items: [{ url, context: uploadContext }],
                }),
            });
            const data = (await resp.json().catch(() => ({}))) as {
                imported?: MediaItem[];
                reused?: MediaItem[];
                failed?: { error?: string }[];
                error?: string;
            };
            if (!resp.ok) {
                uploadMessage = data.error ??
                    `Importul a eșuat (${resp.status}).`;
                return;
            }
            const item = data.imported?.[0] ?? data.reused?.[0];
            if (!item) {
                uploadMessage = data.failed?.[0]?.error ??
                    "Importul a eșuat.";
                return;
            }
            if (imageOnly && item.type !== "image") {
                uploadMessage = "Fișierul importat nu este o imagine.";
                return;
            }
            const reused = (data.reused?.length ?? 0) > 0;
            urlValue = "";
            await load();
            uploadOpen = false;
            bulkNotice = reused
                ? `„${item.filename}” exista deja în Atlas și a fost refolosit.`
                : `Fișier importat: ${item.filename}.`;
        } finally {
            importing = false;
        }
    }

    function onChosen(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        if (input.files?.length) upload(input.files);
        input.value = "";
    }

    function onDrop(event: DragEvent) {
        event.preventDefault();
        dragOver = false;
        if (event.dataTransfer?.files.length) upload(event.dataTransfer.files);
    }

    async function copyUrl(item: MediaItem) {
        await navigator.clipboard.writeText(item.url);
    }

    let deletingId = $state<number | null>(null);
    let blocked = $state<
        { item: MediaItem; usage: UsageRef[]; mode: "trash" | "registry" } | null
    >(null);
    let forceDeleting = $state(false);
    let cancelButton = $state<HTMLButtonElement>();

    const KIND_LABELS: Record<UsageRef["kind"], string> = {
        post: "Articol",
        page: "Pagină",
        event: "Eveniment",
        team: "Echipă",
        person: "Persoană",
        member: "Organizație",
    };

    async function remove(item: MediaItem, mode: "trash" | "registry" = "trash") {
        const retention = trashRetentionDays != null
            ? ` în următoarele ${trashRetentionDays} ${
                trashRetentionDays === 1 ? "zi" : "zile"
            }`
            : "";
        const mesaj = mode === "registry"
            ? `Elimini „${item.filename}” din registrul local?\n\nAssetul nu există în Atlas. Linkurile din conținut care îl folosesc rămân rupte, iar scanarea le va raporta ca referințe orfane.`
            : item.atlasId != null
                ? `Muți „${item.filename}” în coșul Atlas?\n\nFișierul poate fi restaurat${retention} din Coșul media.`
                : `Ștergi definitiv „${item.filename}”?\n\nFișierul va fi eliminat din registrul local.`;
        if (!confirm(mesaj)) return;
        deletingId = item.id;
        error = "";
        try {
            const query = mode === "registry" ? "?registry=true" : "";
            const resp = await fetch(`/api/admin/media/${item.id}${query}`, {
                method: "DELETE",
            });
            const data = (await resp.json().catch(() => ({}))) as {
                error?: string;
                usage?: UsageRef[];
            };
            if (resp.status === 409 && data.usage?.length) {
                blocked = { item, usage: data.usage, mode };
                return;
            }
            if (!resp.ok) {
                error = data.error ?? `Ștergerea a eșuat (${resp.status}).`;
                return;
            }
            await load();
        } finally {
            deletingId = null;
        }
    }

    async function togglePin(item: MediaItem) {
        if (item.atlasId == null) return;
        pinningId = item.id;
        error = "";
        try {
            const resp = await fetch(`/api/admin/media/${item.id}/pin`, {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ pinned: !item.pinned }),
            });
            const data = (await resp.json().catch(() => ({}))) as {
                error?: string;
            };
            if (!resp.ok) {
                error = data.error ?? `Operațiunea a eșuat (${resp.status}).`;
                return;
            }
            await load();
        } finally {
            pinningId = null;
        }
    }

    function cancelBlocked() {
        blocked = null;
    }

    async function bulkPin() {
        if (bulkBusy) return;
        const targets = items.filter((item) => selected.includes(item.id));
        if (targets.length === 0) return;

        bulkBusy = true;
        bulkNotice = null;
        error = "";
        let pinned = 0;
        let failed = 0;
        try {
            for (const item of targets) {
                if (item.atlasId == null) {
                    failed += 1;
                    continue;
                }
                const resp = await fetch(`/api/admin/media/${item.id}/pin`, {
                    method: "PUT",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ pinned: true }),
                });
                if (resp.ok) pinned += 1;
                else failed += 1;
            }
        } finally {
            clearSelection();
            await load();
            bulkBusy = false;
        }
        bulkNotice = `${pinned} ${
            pinned === 1 ? "fișier fixat" : "fișiere fixate"
        }.${failed > 0 ? ` ${failed} nu au putut fi fixate.` : ""}`;
    }

    async function bulkTrash() {
        if (bulkBusy) return;
        const targets = items.filter((item) => selected.includes(item.id));
        if (targets.length === 0) return;
        if (
            !confirm(
                `Muți ${targets.length} ${
                    targets.length === 1 ? "fișier" : "fișiere"
                } în coșul Atlas?\n\nFișierele folosite în conținut sunt sărite.`,
            )
        ) {
            return;
        }

        bulkBusy = true;
        bulkNotice = null;
        error = "";
        let deleted = 0;
        const skipped: string[] = [];
        try {
            for (const item of targets) {
                const registryOnly = item.state === "missing" ||
                    item.state === "purged";
                const query = registryOnly ? "?registry=true" : "";
                const resp = await fetch(
                    `/api/admin/media/${item.id}${query}`,
                    { method: "DELETE" },
                );
                if (resp.ok) {
                    deleted += 1;
                    continue;
                }
                const payload = (await resp.json().catch(() => ({}))) as {
                    error?: string;
                    usage?: UsageRef[];
                };
                skipped.push(
                    payload.usage?.length
                        ? `${item.filename} (folosit în ${payload.usage.length} ${
                            payload.usage.length === 1 ? "loc" : "locuri"
                        })`
                        : `${item.filename} (${payload.error ?? resp.status})`,
                );
            }
        } finally {
            clearSelection();
            await load();
            bulkBusy = false;
        }
        bulkNotice = `${deleted} ${
            deleted === 1 ? "fișier mutat în coș" : "fișiere mutate în coș"
        }.${skipped.length > 0 ? ` Sărite: ${skipped.join("; ")}.` : ""}`;
    }

    async function forceRemove() {
        if (!blocked) return;
        forceDeleting = true;
        error = "";
        try {
            const url = blocked.mode === "registry"
                ? `/api/admin/media/${blocked.item.id}?force=true&registry=true`
                : `/api/admin/media/${blocked.item.id}?force=true`;
            const resp = await fetch(url, {
                method: "DELETE",
            });
            if (!resp.ok) {
                const data = (await resp.json().catch(() => ({}))) as {
                    error?: string;
                };
                error = data.error ?? `Ștergerea a eșuat (${resp.status}).`;
            } else {
                blocked = null;
                await load();
            }
        } finally {
            forceDeleting = false;
        }
    }

    $effect(() => {
        if (!blocked) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") cancelBlocked();
        };
        document.addEventListener("keydown", onKey);
        cancelButton?.focus();
        return () => document.removeEventListener("keydown", onKey);
    });

    onMount(() => {
        load();
        return () => {
            if (searchTimer) clearTimeout(searchTimer);
        };
    });

    interface UsageRef {
        kind: "post" | "page" | "event" | "team" | "person" | "member";
        id: number;
        slug: string;
        title: string;
        fields: string[];
        href: string;
    }
</script>

<div class="@container space-y-4 {canManage && selected.length > 0 ? 'pb-28' : ''}">
    {#if showUploadButton}
        <div class="flex justify-end">
            <button
                type="button"
                class="inline-flex items-center gap-2 rounded-lg bg-oxford px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
                onclick={openUpload}
            >
                <Upload class="h-4 w-4" aria-hidden="true" />
                Adaugă fișier
            </button>
        </div>
    {/if}

    {#if error}
        <p class="rounded-lg border border-cerry/30 bg-cerry/5 p-3 text-sm text-cerry" role="alert">
            {error}
        </p>
    {/if}

    <div class="flex flex-wrap items-center justify-between gap-3">
        {#if !imageOnly}
            <div class="flex flex-wrap gap-2" role="group" aria-label="Filtrează după tip">
                {#each [["all", "Toate"], ["image", "Imagini"], ["document", "Documente"], ["video", "Video"]] as [value, label] (value)}
                    <button
                        type="button"
                        class="rounded-full px-3 py-1 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue {filter === value ? 'bg-oxford text-white' : 'bg-bg text-text hover:bg-bg-alt'}"
                        aria-pressed={filter === value}
                        onclick={() => setFilter(value as typeof filter)}
                    >
                        {label}
                    </button>
                {/each}
            </div>
        {/if}

        <div class="ml-auto flex flex-wrap items-center gap-2">
            <label for="media-search" class="sr-only">Caută fișiere</label>
            <div class="relative w-full sm:w-56">
                <Search
                    class="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
                    aria-hidden="true"
                />
                <input
                    id="media-search"
                    type="search"
                    bind:value={query}
                    oninput={onSearchInput}
                    placeholder="Caută fișiere…"
                    class="w-full rounded-lg border border-bg-alt py-2 pl-8 pr-3 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
                />
            </div>
            <label for="media-sort" class="sr-only">Sortează fișierele</label>
            <select
                id="media-sort"
                value={sort}
                onchange={(event) =>
                    setSort((event.currentTarget as HTMLSelectElement).value as typeof sort)}
                class="rounded-lg border border-bg-alt bg-white px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
            >
                <option value="newest">Cele mai noi</option>
                <option value="oldest">Cele mai vechi</option>
                <option value="name">Nume A–Z</option>
                <option value="name-desc">Nume Z–A</option>
            </select>
        </div>
    </div>

    {#if tagFacets.length > 0}
        <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrează după etichete">
            {#each tagFacets as facet (`${facet.kind}:${facet.tag}`)}
                <button
                    type="button"
                    class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue {selectedTags.includes(
                        facet.tag
                    )
                        ? 'border-oxford bg-oxford text-white'
                        : facet.kind === 'system'
                            ? 'border-bg-alt bg-white text-text hover:bg-bg-alt'
                            : 'border-blue/30 bg-blue/5 text-oxford hover:bg-blue/10'}"
                    aria-pressed={selectedTags.includes(facet.tag)}
                    title={facet.kind === 'system'
                        ? 'Etichetă de sistem (se adaugă la upload)'
                        : 'Etichetă definită de utilizator'}
                    onclick={() => toggleTag(facet.tag)}
                >
                    {facet.tag}
                    <span
                        class="text-[10px] {selectedTags.includes(facet.tag)
                            ? 'text-white/70'
                            : 'text-text-muted'}"
                    >
                        {facet.count}
                    </span>
                </button>
            {/each}
            {#if selectedTags.length > 0}
                <button
                    type="button"
                    class="text-xs font-medium text-oxford underline focus-visible:ring-2 focus-visible:ring-blue"
                    onclick={clearTags}
                >
                    Golește
                </button>
            {/if}
        </div>
    {/if}

    {#if bulkNotice}
        <div
            class="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-blue/30 bg-blue/5 p-3 text-sm text-text"
            role="status"
        >
            <p>{bulkNotice}</p>
            <button
                type="button"
                class="text-xs font-semibold text-oxford underline focus-visible:ring-2 focus-visible:ring-blue"
                onclick={() => (bulkNotice = null)}
            >
                Închide
            </button>
        </div>
    {/if}

    <p class="flex items-center gap-2 text-sm text-text-muted" aria-live="polite">
        {#if loading}
            <span
                class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-bg-alt border-t-oxford"
                aria-hidden="true"
            ></span>
        {/if}
        {total}
        {total === 1 ? "fișier" : "fișiere"}
        {#if pageCount > 1}
            · pagina {currentPage} din {pageCount}
        {/if}
    </p>

    {#if loading && items.length === 0}
        <p class="text-sm text-text-muted">Se încarcă biblioteca media…</p>
    {:else if items.length === 0}
        <p class="text-sm text-text-muted">
            {query.trim() || effectiveFilter !== "all"
                ? "Niciun fișier nu corespunde căutării."
                : "Niciun fișier încărcat."}
        </p>
    {:else}
        <ul
            class="grid grid-cols-2 gap-3 @sm:grid-cols-3 @2xl:grid-cols-4 {loading
                ? 'pointer-events-none opacity-60 transition-opacity'
                : 'transition-opacity'}"
            role="list"
            aria-busy={loading}
        >
            {#each items as item (item.id)}
                <li class="group flex flex-col rounded-lg border border-bg-alt bg-white transition duration-200 hover:border-oxford/30 hover:shadow-md focus-within:shadow-md motion-safe:hover:-translate-y-0.5">
                    {#if canManage}
                        <div class="flex items-center justify-between gap-2 rounded-t-lg border-b border-bg-alt bg-bg/60 px-2 py-1.5">
                            <input
                                type="checkbox"
                                class="h-4 w-4 accent-oxford focus-visible:ring-2 focus-visible:ring-blue"
                                checked={selected.includes(item.id)}
                                onchange={() => toggleSelected(item.id)}
                                aria-label={`Selectează ${item.filename}`}
                            />
                            <ActionMenu label={`Acțiuni pentru ${item.filename}`} class="shrink-0">
                                <a
                                    href={`/admin/media/${item.id}`}
                                    role="menuitem"
                                    class="flex items-center gap-2 rounded px-3 py-1.5 text-sm text-text no-underline hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
                                >
                                    <ExternalLink class="h-4 w-4" aria-hidden="true" />
                                    Detalii
                                </a>
                                <button
                                    type="button"
                                    role="menuitem"
                                    class="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left text-sm text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
                                    onclick={() => copyUrl(item)}
                                >
                                    <Copy class="h-4 w-4" aria-hidden="true" />
                                    Copiază URL
                                </button>
                                {#if item.atlasId != null && item.state !== "missing" && item.state !== "purged"}
                                    <button
                                        type="button"
                                        role="menuitem"
                                        class="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left text-sm text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                                        disabled={pinningId === item.id || deletingId === item.id}
                                        onclick={() => togglePin(item)}
                                    >
                                        {#if item.pinned}
                                            <PinOff class="h-4 w-4" aria-hidden="true" />
                                            {pinningId === item.id ? "Se procesează…" : "Anulează fixarea"}
                                        {:else}
                                            <Pin class="h-4 w-4" aria-hidden="true" />
                                            {pinningId === item.id ? "Se procesează…" : "Fixează"}
                                        {/if}
                                    </button>
                                {/if}
                                {#if item.state === "missing" || item.state === "purged"}
                                    <button
                                        type="button"
                                        role="menuitem"
                                        class="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left text-sm text-cerry hover:bg-cerry/5 focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                                        disabled={deletingId === item.id || pinningId === item.id}
                                        onclick={() => remove(item, "registry")}
                                    >
                                        <FileX2 class="h-4 w-4" aria-hidden="true" />
                                        {deletingId === item.id
                                            ? "Se elimină…"
                                            : "Elimină din registru"}
                                    </button>
                                {:else}
                                    <button
                                        type="button"
                                        role="menuitem"
                                        class="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left text-sm text-cerry hover:bg-cerry/5 focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                                        disabled={deletingId === item.id || pinningId === item.id}
                                        onclick={() => remove(item)}
                                    >
                                        <Trash2 class="h-4 w-4" aria-hidden="true" />
                                        {deletingId === item.id
                                            ? "Se șterge…"
                                            : item.atlasId != null
                                                ? "Mută în coș"
                                                : "Șterge"}
                                    </button>
                                {/if}
                            </ActionMenu>
                        </div>
                    {/if}

                    <div class="relative overflow-hidden {canManage ? '' : 'rounded-t-lg'}">
                        {#if item.type === "image" && item.state !== "missing" && item.state !== "purged"}
                            {#if canManage}
                                <a
                                    href={`/admin/media/${item.id}`}
                                    class="block focus-visible:ring-2 focus-visible:ring-blue"
                                    aria-label={`Deschide detaliile pentru ${item.filename}`}
                                >
									<MediaThumbnail
										src={item.url}
										alt={item.alt}
										width={item.width}
										height={item.height}
										sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
										class="h-32 w-full"
                                        zoom
                                    />
                                </a>
                            {:else}
								<MediaThumbnail
									src={item.url}
									alt={item.alt}
									width={item.width}
									height={item.height}
									sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
									class="h-32 w-full"
                                />
                            {/if}
                        {:else}
                            <div class="flex h-32 w-full items-center justify-center bg-bg-alt text-3xl" aria-hidden="true">
                                {item.state === "missing" || item.state === "purged"
                                    ? "🗑"
                                    : item.type === "video"
                                        ? "▶"
                                        : "📄"}
                            </div>
                        {/if}
                    </div>
                    <div class="space-y-1.5 p-2.5">
                        <div class="flex items-start gap-1.5">
                            {#if canManage}
                                <a
                                    href={`/admin/media/${item.id}`}
                                    class="min-w-0 flex-1 truncate text-xs font-medium text-oxford underline decoration-transparent underline-offset-2 hover:decoration-current focus-visible:ring-2 focus-visible:ring-blue"
                                    title={`Deschide detaliile pentru ${item.filename}`}
                                >
                                    {item.filename}
                                </a>
                            {:else}
                                <p class="min-w-0 flex-1 truncate text-xs font-medium" title={item.filename}>
                                    {item.filename}
                                </p>
                            {/if}
                            {#if item.pinned}
                                <span
                                    class="shrink-0 rounded bg-sunglow/40 px-1.5 py-0.5 text-[10px] font-medium text-text"
                                    title="Fișier fixat: nu este eliminat automat din coș"
                                >
                                    ★ fixat
                                </span>
                            {:else if item.state === "missing"}
                                <span
                                    class="shrink-0 rounded bg-orange/10 px-1.5 py-0.5 text-[10px] font-medium text-orange"
                                    title="Atlas nu cunoaște acest asset; linkul public poate fi rupt"
                                >
                                    lipsește
                                </span>
                            {/if}
                        </div>
                        {#if !canManage}
                            <div class="flex flex-wrap gap-1.5">
                                {#if multiple && onPickMany}
                                    <button
                                        type="button"
                                        class="rounded px-2 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-blue {selected.includes(item.id) ? 'bg-oxford text-white' : 'bg-bg-alt text-text hover:bg-bg'}"
                                        aria-pressed={selected.includes(item.id)}
                                        onclick={() => toggleSelected(item.id)}
                                    >
                                        {selected.includes(item.id) ? '✓ Selectat' : 'Selectează'}
                                    </button>
                                {:else if onPick}
                                    <button
                                        type="button"
                                        class="rounded bg-blue px-2 py-1 text-xs font-medium text-white hover:bg-blue/90 focus-visible:ring-2 focus-visible:ring-blue"
                                        onclick={() => onPick(item)}
                                    >
                                        Inserează
                                    </button>
                                {/if}
                                <button
                                    type="button"
                                    class="rounded bg-bg-alt px-2 py-1 text-xs font-medium text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
                                    onclick={() => copyUrl(item)}
                                >
                                    Copiază URL
                                </button>
                            </div>
                        {/if}
                    </div>
                </li>
            {/each}
        </ul>

        {#if pageCount > 1}
            <nav
                class="flex items-center justify-between gap-3 rounded-xl border border-bg-alt bg-white p-3"
                aria-label="Paginare bibliotecă"
            >
                <button
                    type="button"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-bg-alt px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
                    disabled={loading || currentPage <= 1}
                    onclick={() => goToPage(currentPage - 1)}
                >
                    <ChevronLeft class="h-4 w-4" aria-hidden="true" />
                    Înapoi
                </button>
                <p class="text-sm text-text-muted">Pagina {currentPage} din {pageCount}</p>
                <button
                    type="button"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-bg-alt px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
                    disabled={loading || currentPage >= pageCount}
                    onclick={() => goToPage(currentPage + 1)}
                >
                    Înainte
                    <ChevronRight class="h-4 w-4" aria-hidden="true" />
                </button>
            </nav>
        {/if}
    {/if}

    {#if canManage && selected.length > 0}
        <div
            class="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-[min(92%,44rem)] flex-wrap items-center justify-between gap-3 rounded-xl border border-bg-alt bg-white px-4 py-3 text-text shadow-2xl"
            role="region"
            aria-label="Acțiuni pentru fișierele selectate"
        >
            <p class="text-sm font-medium" aria-live="polite">
                {bulkBusy
                    ? "Se procesează…"
                    : `${selected.length} ${selected.length === 1 ? "selectat" : "selectate"}`}
            </p>
            <div class="flex flex-wrap gap-2">
                <button
                    type="button"
                    class="rounded-lg bg-bg-alt px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                    disabled={bulkBusy}
                    onclick={bulkPin}
                >
                    Fixează
                </button>
                <button
                    type="button"
                    class="rounded-lg border border-cerry/40 px-3 py-1.5 text-sm font-medium text-cerry transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                    disabled={bulkBusy}
                    onclick={bulkTrash}
                >
                    Mută în coș
                </button>
                <button
                    type="button"
                    class="rounded-lg px-3 py-1.5 text-sm font-medium text-text-muted transition-colors hover:bg-bg hover:text-text focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                    disabled={bulkBusy}
                    onclick={clearSelection}
                >
                    Anulează
                </button>
            </div>
        </div>
    {/if}

    {#if multiple && onPickMany}
        <div
            class="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-bg-alt bg-white p-3 shadow-md"
            aria-live="polite"
        >
            <p class="text-sm text-text-muted">
                {selectedItems.length === 1
                    ? "1 imagine selectată"
                    : `${selectedItems.length} imagini selectate`}
            </p>
            <div class="flex gap-2">
                {#if selectedItems.length > 0}
                    <button
                        type="button"
                        class="rounded-lg border border-bg-alt px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
                        onclick={clearSelection}
                    >
                        Anulează selecția
                    </button>
                {/if}
                <button
                    type="button"
                    class="rounded-lg bg-cerry border border-cerry px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cerry-dark focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                    disabled={selectedItems.length === 0}
                    onclick={() => {
                        onPickMany?.(selectedItems);
                        clearSelection();
                    }}
                >
                    Adaugă selecția
                </button>
            </div>
        </div>
    {/if}

    {#if blocked}
        <div
            use:portal
            class="fixed inset-0 z-50 flex items-center justify-center bg-oxford-dark/50 p-4"
            role="presentation"
        >
            <div
                class="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="media-use-title"
                tabindex="-1"
            >
                <h2 id="media-use-title" class="text-lg font-bold text-cerry">
                    „{blocked.item.filename}” este folosit în {blocked.usage.length === 1
                    ? "un singur loc"
                    : `${blocked.usage.length} locuri`}
                </h2>
                <p class="mt-2 text-sm text-text-muted">
                    Ștergerea ar lăsa imaginile/documentele fără sursă în paginile de mai jos:
                </p>
                <ul class="mt-4 space-y-2">
                    {#each blocked.usage as ref (`${ref.kind}:${ref.id}`)}
                        <li class="rounded-lg border border-bg-alt p-3 text-sm">
                            <a
                                href={ref.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                class="font-medium text-blue underline hover:text-blue-light focus-visible:ring-2 focus-visible:ring-blue"
                            >
                                {ref.title}
                            </a>
                            <p class="mt-0.5 text-xs text-text-muted">
                                {KIND_LABELS[ref.kind]}
                                {#if ref.fields.length}
                                    — folosită în {ref.fields.join(", ")}
                                {/if}
                            </p>
                        </li>
                    {/each}
                </ul>
                <div class="mt-5 flex flex-wrap gap-2">
                    <button
                        type="button"
                        class="rounded-lg border border-cerry/40 px-4 py-2 text-sm font-medium text-cerry transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                        disabled={forceDeleting}
                        onclick={forceRemove}
                    >
                        {forceDeleting
                            ? "Se șterge…"
                            : blocked.mode === "registry"
                                ? "Elimină oricum din registru"
                                : "Șterge oricum (paginile rămân fără sursă)"}
                    </button>
                    <button
                        type="button"
                        bind:this={cancelButton}
                        class="rounded-lg bg-oxford px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
                        onclick={cancelBlocked}
                    >
                        Anulează
                    </button>
                </div>
            </div>
        </div>
    {/if}

    {#if uploadOpen}
        <div
            use:portal
            class="fixed inset-0 z-50 flex items-center justify-center bg-oxford-dark/50 p-4"
            role="presentation"
            onclick={(event) => {
                if (event.target === event.currentTarget) closeUpload();
            }}
        >
            <div
                class="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
                role="dialog"
                aria-modal="true"
                aria-labelledby="upload-title"
                tabindex="-1"
            >
                <div class="flex items-start justify-between gap-3">
                    <div>
                        <h2 id="upload-title" class="text-lg font-bold text-oxford">Adaugă fișier</h2>
                        <p class="mt-1 text-sm text-text-muted">
                            Trage fișiere, alege-le de pe calculator sau importă-le dintr-un URL.
                        </p>
                    </div>
                    <button
                        type="button"
                        bind:this={closeUploadButton}
                        class="rounded p-1 text-text-muted hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
                        aria-label="Închide"
                        onclick={closeUpload}
                    >
                        <X class="h-5 w-5" aria-hidden="true" />
                    </button>
                </div>

                <div
                    class="mt-4 rounded-lg border-2 border-dashed p-6 text-center transition-colors {dragOver
                        ? 'border-blue bg-blue/5'
                        : 'border-bg-alt bg-bg'}"
                    role="region"
                    aria-label="Zonă upload fișiere"
                    ondragover={(event) => {
                        event.preventDefault();
                        dragOver = true;
                    }}
                    ondragleave={() => (dragOver = false)}
                    ondrop={onDrop}
                >
                    <p class="mb-3 text-sm text-text-muted">
                        {imageOnly
                            ? `Trage imagini aici sau alege-le. Formate permise: WEBP, JPG, JXL sau PNG (max ${maxSizeLabel}).`
                            : "Trage fișiere aici sau alege-le de pe calculator. Imagini, documente PDF/Word, video (max 25 MB)."}
                    </p>
                    <button
                        type="button"
                        class="inline-flex items-center justify-center gap-2 rounded-lg bg-oxford px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                        disabled={uploading}
                        onclick={() => fileInput?.click()}
                    >
                        {#if uploading}
                            <span
                                class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white"
                                aria-hidden="true"
                            ></span>
                        {:else}
                            <Upload class="h-4 w-4" aria-hidden="true" />
                        {/if}
                        {uploading ? "Se încarcă…" : "Alege fișiere"}
                    </button>
                    <input
                        bind:this={fileInput}
                        type="file"
                        multiple
                        accept={imageOnly ? IMAGE_ACCEPT : undefined}
                        class="hidden"
                        onchange={onChosen}
                        aria-label="Selectează fișiere pentru upload"
                    />
                </div>

                <form
                    class="mt-5 border-t border-bg-alt pt-4"
                    onsubmit={(event) => {
                        event.preventDefault();
                        importFromUrl();
                    }}
                >
                    <label for="media-import-url" class="block text-sm font-medium text-text">
                        Importă dintr-un URL
                    </label>
                    <div class="mt-1.5 flex flex-wrap gap-2">
                        <input
                            id="media-import-url"
                            type="url"
                            bind:value={urlValue}
                            placeholder="https://exemplu.ro/fișier.jpg"
                            class="min-w-0 flex-1 rounded-lg border border-bg-alt px-3 py-2 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
                            disabled={importing}
                        />
                        <button
                            type="submit"
                            class="inline-flex items-center justify-center gap-2 rounded-lg border border-bg-alt px-3 py-2 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                            disabled={importing || urlValue.trim() === ""}
                        >
                            {#if importing}
                                <span
                                    class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-bg-alt border-t-oxford"
                                    aria-hidden="true"
                                ></span>
                            {:else}
                                <Link class="h-4 w-4" aria-hidden="true" />
                            {/if}
                            {importing ? "Se importă…" : "Importă"}
                        </button>
                    </div>
                    <p class="mt-1 text-xs text-text-muted">
                        Fișierul este descărcat și copiat în Atlas; linkul extern nu este folosit
                        direct.
                    </p>
                </form>

                {#if uploadMessage}
                    <p
                        class="mt-3 rounded-lg border border-cerry/30 bg-cerry/5 p-2.5 text-sm text-cerry"
                        role="alert"
                    >
                        {uploadMessage}
                    </p>
                {/if}

                <div class="mt-5 flex justify-end">
                    <button
                        type="button"
                        class="rounded-lg border border-bg-alt px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                        disabled={uploading || importing}
                        onclick={closeUpload}
                    >
                        Închide
                    </button>
                </div>
            </div>
        </div>
    {/if}
</div>
