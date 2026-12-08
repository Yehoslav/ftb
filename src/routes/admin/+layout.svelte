<script lang="ts">
	import {
		ArrowLeft,
		BookOpen,
		Building2,
		CalendarDays,
		DatabaseBackup,
		Images,
		KeyRound,
		LayoutDashboard,
		LogOut,
		Newspaper,
		Settings,
		UserCog,
		Users
	} from '@lucide/svelte';
	import ActionMenu from '$lib/components/admin/ActionMenu.svelte';
	import AtlasImage from '$lib/components/AtlasImage.svelte';
	import type { LayoutProps } from './$types';
	import { page } from '$app/state';

	let { data, children }: LayoutProps = $props();

	const navItems = [
		{ href: '/admin', label: 'Panou principal', exact: true, adminOnly: false, icon: LayoutDashboard },
		{ href: '/admin/postari', label: 'Noutăți', exact: false, adminOnly: false, icon: Newspaper },
		{ href: '/admin/ghiduri', label: 'Ghiduri', exact: false, adminOnly: false, icon: BookOpen },
		{ href: '/admin/evenimente', label: 'Evenimente', exact: false, adminOnly: false, icon: CalendarDays },
		{ href: '/admin/echipa', label: 'Echipă', exact: false, adminOnly: false, icon: Users },
		{ href: '/admin/membri', label: 'Organizații membre', exact: false, adminOnly: false, icon: Building2 },
		{ href: '/admin/media', label: 'Bibliotecă media', exact: false, adminOnly: false, icon: Images },
		{ href: '/admin/utilizatori', label: 'Utilizatori', exact: false, adminOnly: true, icon: UserCog },
		{ href: '/admin/backup', label: 'Backup & restore', exact: false, adminOnly: true, icon: DatabaseBackup }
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
						{@const Icon = item.icon}
						<li>
							<a
								href={item.href}
								class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium no-underline transition-colors focus-visible:ring-2 focus-visible:ring-blue {isActive(
									item.href,
									item.exact
								)
									? 'bg-oxford text-white'
									: 'text-text hover:bg-bg-alt'}"
								aria-current={isActive(item.href, item.exact) ? 'page' : undefined}
							>
								<Icon class="h-4 w-4 shrink-0" aria-hidden="true" />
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
							<AtlasImage
								src={data.avatarUrl}
								alt=""
								sizes="32px"
								class="h-8 w-8 shrink-0 rounded-full object-cover"
								loading="lazy"
								fit="cover"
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
						<Settings class="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
					{/snippet}

					<a
						href="/admin/parola"
						role="menuitem"
						class="flex items-center gap-2 rounded px-3 py-2 text-sm text-text no-underline transition-colors hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
					>
						<KeyRound class="h-4 w-4" aria-hidden="true" />
						Schimbă parola
					</a>
					<a
						href="/"
						role="menuitem"
						class="flex items-center gap-2 rounded px-3 py-2 text-sm text-text no-underline transition-colors hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
					>
						<ArrowLeft class="h-4 w-4" aria-hidden="true" />
						Înapoi la site
					</a>
					<form method="POST" action="/logout">
						<button
							type="submit"
							role="menuitem"
							class="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-cerry transition-colors hover:bg-cerry/5 focus-visible:ring-2 focus-visible:ring-blue"
						>
							<LogOut class="h-4 w-4" aria-hidden="true" />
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
