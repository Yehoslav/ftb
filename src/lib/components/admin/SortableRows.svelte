<script lang="ts" generics="T">
	import type { Snippet } from 'svelte';

	interface Props {
		items: T[];
		/** Stable row identity, used as the each key and to track the drag. */
		id: (item: T) => number;
		/** Human label for the accessibility text on the move buttons. */
		labelOf: (item: T) => string;
		/**
		 * Optional contiguous grouping. Dropping an item outside its own group is
		 * clamped to the group's slot range, so the visual grouping survives a drag.
		 */
		groupOf?: (item: T) => string;
		disabled?: boolean;
		/** Receives the new visual order; only called once, on drop. */
		onReorder: (next: T[]) => void;
		/** Row content rendered after the drag handle and move buttons. */
		row: Snippet<[T, number]>;
	}

	let {
		items,
		id,
		labelOf,
		groupOf,
		disabled = false,
		onReorder,
		row
	}: Props = $props();

	let draggingId = $state<number | null>(null);
	let dropIndex = $state<number | null>(null);

	function groupBounds(item: T): { min: number; max: number } {
		if (!groupOf) return { min: 0, max: items.length };
		const key = groupOf(item);
		const first = items.findIndex((other) => groupOf(other) === key);
		if (first === -1) return { min: 0, max: items.length };
		let last = first;
		for (let i = items.length - 1; i > first; i -= 1) {
			if (groupOf(items[i]) === key) {
				last = i;
				break;
			}
		}
		return { min: first, max: last + 1 };
	}

	/** Clamp an insertion slot (0…items.length) to the item's own group. */
	function clampSlot(item: T, slot: number): number {
		const { min, max } = groupBounds(item);
		return Math.min(Math.max(slot, min), max);
	}

	/** New array with `item` inserted at `slot`, or null when nothing changes. */
	function reorderTo(item: T, slot: number): T[] | null {
		const from = items.findIndex((other) => id(other) === id(item));
		if (from === -1) return null;
		const target = clampSlot(item, slot);
		const insertAt = from < target ? target - 1 : target;
		if (insertAt === from) return null;
		const next = [...items];
		next.splice(from, 1);
		next.splice(insertAt, 0, item);
		return next;
	}

	function canMove(index: number, direction: -1 | 1): boolean {
		if (disabled) return false;
		const item = items[index];
		if (!item) return false;
		const slot = direction === -1 ? index - 1 : index + 2;
		if (slot < 0 || slot > items.length) return false;
		const { min, max } = groupBounds(item);
		return slot >= min && slot <= max;
	}

	function move(index: number, direction: -1 | 1) {
		const item = items[index];
		if (!item || !canMove(index, direction)) return;
		const next = reorderTo(item, direction === -1 ? index - 1 : index + 2);
		if (next) onReorder(next);
	}

	function onDragStart(event: DragEvent, item: T) {
		if (disabled || !event.dataTransfer) {
			event.preventDefault();
			return;
		}
		draggingId = id(item);
		dropIndex = null;

		const listItem = (event.currentTarget as HTMLElement).closest('li');
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', String(draggingId));
		if (!listItem) return;

		// Ghost preview: a translucent copy of the whole row that follows the
		// pointer, while the original row stays in place as a placeholder.
		const rect = listItem.getBoundingClientRect();
		const ghost = listItem.cloneNode(true) as HTMLElement;
		ghost.setAttribute('aria-hidden', 'true');
		ghost.style.cssText =
			`position:fixed;top:-1000px;left:-1000px;width:${rect.width}px;pointer-events:none;opacity:.55;`;
		document.body.appendChild(ghost);
		event.dataTransfer.setDragImage(
			ghost,
			event.clientX - rect.left,
			event.clientY - rect.top
		);
		setTimeout(() => ghost.remove(), 0);
	}

	function onDragOver(event: DragEvent, index: number) {
		if (draggingId === null) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		dropIndex = event.clientY > rect.top + rect.height / 2 ? index + 1 : index;
	}

	function onDrop(event: DragEvent) {
		event.preventDefault();
		const dragged = items.find((item) => id(item) === draggingId);
		const slot = dropIndex;
		resetDrag();
		if (!dragged || slot === null) return;
		const next = reorderTo(dragged, slot);
		if (next) onReorder(next);
	}

	function resetDrag() {
		draggingId = null;
		dropIndex = null;
	}
</script>

<ul
	class="rounded-xl border border-bg-alt bg-white"
	role="list"
	ondragover={(event) => {
		if (draggingId !== null) event.preventDefault();
	}}
	ondrop={onDrop}
>
	{#each items as item, index (id(item))}
		{@const dragged = draggingId === id(item)}
		<li
			class="relative flex flex-wrap items-center gap-3 border-b border-bg-alt px-4 py-3 transition-opacity last:border-b-0 sm:flex-nowrap {dragged
				? 'opacity-40'
				: ''}"
			ondragover={(event) => onDragOver(event, index)}
		>
			{#if draggingId !== null && dropIndex === index}
				<span
					class="pointer-events-none absolute inset-x-2 -top-px border-t-2 border-dashed border-sunglow"
					aria-hidden="true"
				></span>
			{/if}

			<div class="flex shrink-0 items-center gap-2">
				<span
					class="flex h-8 w-4 shrink-0 touch-none select-none flex-col justify-center gap-[3px] text-text-muted hover:text-oxford {disabled
						? 'cursor-not-allowed opacity-40'
						: 'cursor-grab active:cursor-grabbing'}"
					draggable={!disabled}
					ondragstart={(event) => onDragStart(event, item)}
					ondragend={resetDrag}
					title="Trage pentru a schimba ordinea"
					aria-hidden="true"
				>
					<span class="flex justify-center gap-[3px]">
						<span class="h-1 w-1 rounded-full bg-current"></span>
						<span class="h-1 w-1 rounded-full bg-current"></span>
					</span>
					<span class="flex justify-center gap-[3px]">
						<span class="h-1 w-1 rounded-full bg-current"></span>
						<span class="h-1 w-1 rounded-full bg-current"></span>
					</span>
					<span class="flex justify-center gap-[3px]">
						<span class="h-1 w-1 rounded-full bg-current"></span>
						<span class="h-1 w-1 rounded-full bg-current"></span>
					</span>
				</span>

				<div class="flex flex-col">
					<button
						type="button"
						class="flex h-7 w-7 items-center justify-center rounded border border-bg-alt text-xs text-text-muted hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
						title="Mută mai sus"
						aria-label={`Mută „${labelOf(item)}” mai sus în listă`}
						disabled={!canMove(index, -1)}
						onclick={() => move(index, -1)}
					>
						▲
					</button>
					<button
						type="button"
						class="mt-1 flex h-7 w-7 items-center justify-center rounded border border-bg-alt text-xs text-text-muted hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-40"
						title="Mută mai jos"
						aria-label={`Mută „${labelOf(item)}” mai jos în listă`}
						disabled={!canMove(index, 1)}
						onclick={() => move(index, 1)}
					>
						▼
					</button>
				</div>
			</div>

			{@render row(item, index)}
		</li>
	{/each}

	{#if draggingId !== null && dropIndex === items.length}
		<li class="pointer-events-none relative h-0" aria-hidden="true">
			<span
				class="absolute inset-x-2 -top-px border-t-2 border-dashed border-sunglow"
			></span>
		</li>
	{/if}
</ul>
