<script lang="ts">
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import { romaniaJudete, type JudetId } from '$lib/data/romaniaJudete';

	export interface OrganizatieHarta {
		abreviere: string;
		nume: string;
		oras: string;
		judet: string;
		logo?: string;
		logoWidth?: number;
		logoHeight?: number;
	}

	interface Highlight {
		id: JudetId;
		name: string;
		count: number;
		membri?: OrganizatieHarta[];
	}

	let {
		highlight = [],
		title = 'Județele unde avem organizații membre',
	}: { highlight?: Highlight[]; title?: string } = $props();

	const toateJudetele = Object.keys(romaniaJudete) as JudetId[];
	const peJudete = $derived(new Map(highlight.map((item) => [item.id, item])));

	let hoveredId = $state<JudetId | null>(null);
	let pinnedId = $state<JudetId | null>(null);
	let popup = $state<{ x: number; y: number; below: boolean } | null>(null);
	let wrapper = $state<HTMLDivElement | null>(null);
	let card = $state<HTMLDivElement | null>(null);

	const activId = $derived(pinnedId ?? hoveredId);
	const activ = $derived(activId ? peJudete.get(activId) ?? null : null);

	function initials(nume: string): string {
		return nume
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((part) => part[0])
			.join('')
			.toUpperCase();
	}

	function plural(count: number): string {
		return count === 1 ? 'organizație' : 'organizații';
	}

	/** Place the card over the county's centroid, clamped inside the map. */
	function pozitioneaza(element: SVGGraphicsElement) {
		if (!wrapper) return;
		const box = wrapper.getBoundingClientRect();
		if (!box.width || !box.height) return;
		const shape = element.getBBox();
		const scaleX = box.width / 1000;
		const scaleY = box.height / 704;
		const cx = (shape.x + shape.width / 2) * scaleX;
		const cy = (shape.y + shape.height / 2) * scaleY;
		const jumatate = Math.min(150, Math.max(box.width / 2 - 8, 0));
		popup = {
			x: Math.min(Math.max(cx, jumatate), box.width - jumatate),
			y: cy,
			// Counties near the top row get the card underneath.
			below: cy < box.height * 0.42,
		};
	}

	function arata(id: JudetId, element: SVGGraphicsElement) {
		if (pinnedId) return;
		hoveredId = id;
		pozitioneaza(element);
	}

	function ascunde() {
		hoveredId = null;
	}

	function fixeaza(id: JudetId, element: SVGGraphicsElement) {
		if (pinnedId === id) {
			pinnedId = null;
			hoveredId = id;
			return;
		}
		pinnedId = id;
		hoveredId = id;
		pozitioneaza(element);
	}

	function inchide() {
		pinnedId = null;
		hoveredId = null;
	}

	function onTasta(event: KeyboardEvent, id: JudetId, element: SVGGraphicsElement) {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			fixeaza(id, element);
		}
	}
</script>

<svelte:window
	onclick={(event) => {
		if (!pinnedId) return;
		// County clicks stop propagation; the card itself is not "outside".
		if (card?.contains(event.target as Node)) return;
		inchide();
	}}
	onkeydown={(event) => {
		if (event.key === 'Escape') inchide();
	}}
/>

<div class="relative" bind:this={wrapper}>
	<svg
		viewBox="0 0 1000 704"
		class="block h-auto w-full"
		role="group"
		aria-label={title}
		shape-rendering="geometricPrecision"
	>
		<title>{title}</title>
		{#each toateJudetele as id (id)}
			{@const date = peJudete.get(id)}
			{#if date}
				<path
					class="judet judet-active {activId === id ? 'judet-selectat' : ''}"
					d={romaniaJudete[id].d}
					fill="currentColor"
					tabindex="0"
					role="button"
					aria-label={`${date.name}: ${date.count} ${plural(date.count)}`}
					aria-expanded={pinnedId === id}
					onmouseenter={(event) => arata(id, event.currentTarget)}
					onmouseleave={ascunde}
					onfocus={(event) => arata(id, event.currentTarget)}
					onblur={ascunde}
					onclick={(event) => {
						event.stopPropagation();
						fixeaza(id, event.currentTarget);
					}}
					onkeydown={(event) => onTasta(event, id, event.currentTarget)}
				>
					<title>{romaniaJudete[id].name} — {date.count} {plural(date.count)}</title>
				</path>
			{:else}
				<path class="judet" d={romaniaJudete[id].d} fill="currentColor">
					<title>{romaniaJudete[id].name}</title>
				</path>
			{/if}
		{/each}

		<!-- București is tiny on the map: a transparent disc enlarges the hover/click target. -->
		{#if peJudete.has('ROB')}
			{@const bucuresti = peJudete.get('ROB')}
			<circle
				cx="608"
				cy="564"
				r="34"
				fill="transparent"
				class="judet-hit"
				aria-hidden="true"
				onmouseenter={(event) => arata('ROB', event.currentTarget)}
				onmouseleave={ascunde}
				onclick={(event) => {
					event.stopPropagation();
					fixeaza('ROB', event.currentTarget);
				}}
			>
				<title>București — {bucuresti?.count} {plural(bucuresti?.count ?? 0)}</title>
			</circle>
		{/if}
	</svg>

	{#if activ && popup}
		<div
			bind:this={card}
			class="absolute z-20 w-72 max-w-[calc(100%_-_1rem)] rounded-xl border border-bg-alt bg-white p-4 text-left shadow-xl {pinnedId
				? 'pointer-events-auto'
				: 'pointer-events-none'}"
			style:left="{popup.x}px"
			style:top="{popup.y}px"
			style:transform={popup.below
				? 'translate(-50%, 12px)'
				: 'translate(-50%, calc(-100% - 12px))'}
			aria-live="polite"
		>
			<p class="text-xs font-semibold uppercase tracking-widest text-text-muted">
				{activ.name}
			</p>
			<p class="mt-0.5 text-sm font-semibold text-text">
				{activ.count}
				{plural(activ.count)}
			</p>

			{#if activ.membri && activ.membri.length > 0}
				<ul class="mt-3 max-h-56 space-y-2.5 overflow-y-auto">
					{#each activ.membri as membru (membru.abreviere + membru.nume)}
						<li class="flex items-center gap-2.5">
							{#if membru.logo}
								<AtlasImage
									src={membru.logo}
									alt=""
									width={membru.logoWidth}
									height={membru.logoHeight}
									sizes="40px"
									class="h-9 w-9 shrink-0 rounded-md object-contain"
									loading="lazy"
									fit="contain"
								/>
							{:else}
								<span
									class="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-oxford/10 text-[11px] font-semibold text-oxford"
									aria-hidden="true"
								>
									{initials(membru.abreviere || membru.nume)}
								</span>
							{/if}
							<div class="min-w-0">
								<p class="truncate text-sm font-medium text-text">
									{membru.abreviere}
								</p>
								<p class="truncate text-xs text-text-muted">{membru.nume}</p>
								<p class="truncate text-xs text-text-muted">
									{membru.oras}, jud. {membru.judet}
								</p>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>

<style>
	.judet {
		fill: var(--color-bg-alt);
		stroke: var(--color-bg);
		stroke-width: 1;
		stroke-linejoin: round;
		transition: fill 0.2s ease;
	}
	.judet-active {
		fill: var(--color-oxford);
		cursor: pointer;
	}
	.judet-active:hover,
	.judet-selectat {
		fill: var(--color-blue);
	}
	.judet:focus-visible {
		outline: 2px solid var(--color-text);
		outline-offset: 2px;
	}
	.judet-hit {
		cursor: pointer;
		pointer-events: all;
	}
</style>
