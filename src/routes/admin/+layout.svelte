<script lang="ts">
	import ActionMenu from '$lib/components/admin/ActionMenu.svelte';
	import type { LayoutProps } from './$types';
	import { page } from '$app/state';

	let { data, children }: LayoutProps = $props();

	const navItems = [
		{ href: '/admin', label: 'Panou principal', exact: true, adminOnly: false },
		{ href: '/admin/postari', label: 'Noutăți', exact: false, adminOnly: false },
		{ href: '/admin/ghiduri', label: 'Ghiduri', exact: false, adminOnly: false },
		{ href: '/admin/evenimente', label: 'Evenimente', exact: false, adminOnly: false },
		{ href: '/admin/echipa', label: 'Echipă', exact: false, adminOnly: false },
		{ href: '/admin/membri', label: 'Organizații membre', exact: false, adminOnly: false },
		{ href: '/admin/media', label: 'Bibliotecă media', exact: false, adminOnly: false },
		{ href: '/admin/utilizatori', label: 'Utilizatori', exact: false, adminOnly: true },
		{ href: '/admin/backup', label: 'Backup & restore', exact: false, adminOnly: true }
	];

	const visibleNavItems = $derived(
		navItems.filter((item) => !item.adminOnly || data.user?.role === 'admin')
	);

	const isActive = (href: string, exact: boolean) =>
		exact ? page.url.pathname === href : page.url.pathname.startsWith(href);

	const initials = $derived(
		(data.user?.displayName ?? '')
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((word) => word[0]?.toUpperCase() ?? '')
			.join('') || (data.user?.username[0]?.toUpperCase() ?? '?')
	);
</script>

{#if data.user}
	<div class="min-h-screen bg-bg">
		<a
			href="#admin-content"
			class="fixed -top-full left-4 z-60 px-4 py-2 bg-white text-oxford rounded-lg shadow-lg border border-bg-alt text-sm font-medium no-underline focus:top-4 transition-all duration-150"
		>
			Sari la conținut
		</a>

		<aside
			class="fixed inset-y-0 left-0 z-30 flex w-56 flex-col overflow-y-auto overscroll-contain border-r border-bg-alt bg-white"
			aria-label="Navigare admin"
		>
			<div class="border-b border-bg-alt px-5 py-4">
				<a href="/admin" class="text-lg font-bold text-oxford no-underline">FTB Admin</a>
				<p class="mt-0.5 text-xs text-text-muted">Gestionare conținut</p>
			</div>

			<nav class="flex-1 px-3 py-4">
				<ul class="space-y-1" role="list">
					{#each visibleNavItems as item (item.href)}
						<li>
							<a
								href={item.href}
								class="block rounded-lg px-3 py-2 text-sm font-medium no-underline transition-colors focus-visible:ring-2 focus-visible:ring-blue {isActive(
									item.href,
									item.exact
								)
									? 'bg-oxford text-white'
									: 'text-text hover:bg-bg-alt'}"
								aria-current={isActive(item.href, item.exact) ? 'page' : undefined}
							>
								{item.label}
							</a>
						</li>
					{/each}
				</ul>
			</nav>

			<div class="border-t border-bg-alt p-3">
				<ActionMenu
					placement="top"
					align="left"
					menuClass="w-full"
					triggerClass="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
				>
					{#snippet trigger()}
						{#if data.avatarUrl}
							<img
								src={data.avatarUrl}
								alt=""
								class="h-8 w-8 shrink-0 rounded-full object-cover"
								loading="lazy"
							/>
						{:else}
							<span
								class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-oxford text-xs font-semibold text-white"
								aria-hidden="true"
							>
								{initials}
							</span>
						{/if}
						<span class="min-w-0 flex-1">
							<span class="block truncate text-sm font-medium" title={data.user?.displayName}>
								{data.user?.displayName}
							</span>
							<span class="block truncate text-xs text-text-muted">
								{data.user?.role === 'admin' ? 'Administrator' : 'Editor'}
							</span>
						</span>
						<svg
							class="h-4 w-4 shrink-0 text-text-muted"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							aria-hidden="true"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065Z"
							/>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
							/>
						</svg>
					{/snippet}

					<a
						href="/admin/parola"
						role="menuitem"
						class="block rounded px-3 py-2 text-sm text-text no-underline transition-colors hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
					>
						Schimbă parola
					</a>
					<a
						href="/"
						role="menuitem"
						class="block rounded px-3 py-2 text-sm text-text no-underline transition-colors hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
					>
						← Înapoi la site
					</a>
					<form method="POST" action="/logout">
						<button
							type="submit"
							role="menuitem"
							class="block w-full rounded px-3 py-2 text-left text-sm text-cerry transition-colors hover:bg-cerry/5 focus-visible:ring-2 focus-visible:ring-blue"
						>
							Deconectare
						</button>
					</form>
				</ActionMenu>
			</div>
		</aside>

		<div class="min-h-screen pl-56">
			<div id="admin-content" class="min-w-0 p-6 lg:p-10">
				{@render children()}
			</div>
		</div>
	</div>
{:else}
	{@render children()}
{/if}
