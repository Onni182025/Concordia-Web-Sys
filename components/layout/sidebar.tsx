'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactElement } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { can, type Permission } from '@/lib/rbac';
import {
  LayoutDashboard,
  FileText,
  ClipboardList,
  Package,
  ArrowDownLeft,
  History,
  Users,
  LogOut,
  Settings,
  BarChart3,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import { reportNavigation } from '@/lib/reports';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

const sidebarPreferenceKey = 'concordia-sidebar-collapsed';

export default function Sidebar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [preferenceLoaded, setPreferenceLoaded] = useState(false);
  const [reportsOpen, setReportsOpen] = useState(pathname.startsWith('/reports'));
  const [reportsPopoverOpen, setReportsPopoverOpen] = useState(false);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(sidebarPreferenceKey) === 'true');
    setPreferenceLoaded(true);
  }, []);

  useEffect(() => {
    if (preferenceLoaded) window.localStorage.setItem(sidebarPreferenceKey, String(collapsed));
  }, [collapsed, preferenceLoaded]);

  useEffect(() => {
    if (pathname.startsWith('/reports')) setReportsOpen(true);
    setReportsPopoverOpen(false);
  }, [pathname]);

  const menuItems = [
    {
      title: 'Dashboard',
      href: '/',
      icon: LayoutDashboard,
      permission: 'dashboard:view'
    },
    {
      title: 'Job Orders',
      href: '/work-orders',
      icon: FileText,
      permission: 'work-orders:view'
    },
    {
      title: 'Stock Requisitions',
      href: '/mrs',
      icon: ClipboardList,
      permission: 'mrs:view'
    },
    {
      title: 'Inventory Stock',
      href: '/inventory',
      icon: Package,
      permission: 'inventory:view'
    },
    {
      title: 'Receiving (DR/Invoice)',
      href: '/receiving',
      icon: ArrowDownLeft,
      permission: 'receiving:view'
    },
    {
      title: 'Stock Movements',
      href: '/movements',
      icon: History,
      permission: 'movements:view'
    },
    {
      title: 'User Management',
      href: '/users',
      icon: Users,
      permission: 'users:view'
    }
  ];

  const filteredMenu = menuItems.filter(item => 
    user && can(user.role, item.permission as Permission, user.permissions)
  );

  return (
    <TooltipProvider delayDuration={250}>
      <aside className={cn(
        'flex h-screen shrink-0 flex-col border-r border-neutral-800 bg-neutral-900 text-white transition-[width] duration-300 ease-in-out',
        collapsed ? 'w-16' : 'w-64',
      )}>
      <div className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden border-b border-neutral-800 transition-[height,padding] duration-300',
        collapsed ? 'h-20 px-2' : 'h-36 px-4 py-2',
      )}>
        <Image
          src="/concordia-logo.png"
          alt="Concordia Agribusiness Corporation"
          width={220}
          height={220}
          priority
          className={cn('shrink-0 object-contain transition-[height,width] duration-300', collapsed ? 'h-12 w-12' : 'h-32 w-full')}
        />
      </div>

      <div className={cn('shrink-0 border-b border-neutral-800 bg-neutral-950/50 transition-[padding] duration-300', collapsed ? 'p-2' : 'p-4')}>
        <div className={cn('mb-3 flex items-center', collapsed ? 'justify-center' : 'gap-3')}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-sm font-bold text-white">
            {user?.name.charAt(0)}
          </div>
          {!collapsed && <div className="min-w-0 overflow-hidden">
            <p className="text-sm font-medium truncate">{user?.name}</p>
            <span className="inline-block text-[9px] bg-emerald-950 text-emerald-400 px-2 py-0.5 rounded font-semibold border border-emerald-800/50 truncate max-w-full">
              {user?.role.replace(/_/g, ' ')}
            </span>
          </div>}
        </div>
      </div>

      <nav className={cn('flex-1 space-y-1 overflow-y-auto transition-[padding] duration-300', collapsed ? 'px-2 py-4' : 'p-4')}>
        {filteredMenu.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;
          return (
            <SidebarTooltip key={item.href} collapsed={collapsed} label={item.title}>
              <Link
                href={item.href}
                aria-label={item.title}
                className={cn(
                  'flex w-full items-center rounded-lg py-2.5 text-sm font-medium transition-all duration-200',
                  collapsed ? 'justify-center px-2' : 'gap-3 px-3',
                  isActive
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/20'
                    : 'text-neutral-400 hover:bg-emerald-950 hover:text-emerald-100 focus-visible:bg-emerald-950 focus-visible:text-emerald-100',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className={cn('overflow-hidden whitespace-nowrap transition-[width,opacity] duration-200', collapsed ? 'w-0 opacity-0' : 'flex-1 opacity-100')}>{item.title}</span>
              </Link>
            </SidebarTooltip>
          );
        })}
        {user && can(user.role, 'reports:view', user.permissions) && (
          collapsed ? (
            <Popover open={reportsPopoverOpen} onOpenChange={setReportsPopoverOpen}>
              <SidebarTooltip collapsed={collapsed} label="Reports">
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="Reports"
                    aria-expanded={reportsPopoverOpen}
                    className={cn(
                      'flex w-full items-center justify-center rounded-lg px-2 py-2.5 text-sm font-medium transition-all duration-200',
                      pathname.startsWith('/reports')
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/20'
                        : 'text-neutral-400 hover:bg-emerald-950 hover:text-emerald-100 focus-visible:bg-emerald-950 focus-visible:text-emerald-100',
                    )}
                  >
                    <BarChart3 className="h-4 w-4 shrink-0" />
                  </button>
                </PopoverTrigger>
              </SidebarTooltip>
              <PopoverContent side="right" align="start" sideOffset={8} className="w-64 border-neutral-700 bg-neutral-900 p-2 text-white">
                <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-emerald-400">Reports</p>
                <div className="space-y-1">
                  {reportNavigation.map(report => {
                    const href = `/reports/${report.key}`;
                    const isActive = pathname === href;
                    return (
                      <Link
                        key={report.key}
                        href={href}
                        className={cn(
                          'block rounded-md px-3 py-2 text-xs font-medium transition-colors',
                          isActive ? 'bg-emerald-700 text-white' : 'text-neutral-300 hover:bg-emerald-950 hover:text-emerald-100 focus-visible:bg-emerald-950 focus-visible:text-emerald-100',
                        )}
                      >
                        {report.label}
                      </Link>
                    );
                  })}
                </div>
              </PopoverContent>
            </Popover>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => setReportsOpen(open => !open)}
                aria-expanded={reportsOpen}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-all duration-200',
                  pathname.startsWith('/reports')
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/20'
                    : 'text-neutral-400 hover:bg-emerald-950 hover:text-emerald-100 focus-visible:bg-emerald-950 focus-visible:text-emerald-100',
                )}
              >
                <BarChart3 className="h-4 w-4 shrink-0" />
                <span className="flex-1">Reports</span>
                {reportsOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
              {reportsOpen && (
                <div className="ml-4 mt-1 space-y-1 border-l border-neutral-700 pl-3">
                  {reportNavigation.map(report => {
                    const href = `/reports/${report.key}`;
                    const isActive = pathname === href;
                    return (
                      <Link
                        key={report.key}
                        href={href}
                        className={cn(
                          'block rounded-md px-3 py-2 text-xs font-medium transition-colors',
                          isActive ? 'bg-emerald-700 text-white' : 'text-neutral-400 hover:bg-emerald-950 hover:text-emerald-100 focus-visible:bg-emerald-950 focus-visible:text-emerald-100',
                        )}
                      >
                        {report.label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )
        )}
      </nav>

      <div className={cn('shrink-0 border-t border-neutral-800 transition-[padding] duration-300', collapsed ? 'space-y-1 px-2 py-3' : 'space-y-1 p-4')}>
        <SidebarTooltip collapsed={collapsed} label="Expand sidebar">
          <button
            type="button"
            onClick={() => setCollapsed(current => !current)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            className={cn(
              'flex w-full items-center rounded-lg py-2.5 text-sm font-medium text-neutral-400 transition-colors hover:bg-emerald-950 hover:text-emerald-100 focus-visible:bg-emerald-950 focus-visible:text-emerald-100',
              collapsed ? 'justify-center px-2' : 'gap-3 px-3',
            )}
          >
            {collapsed ? <ChevronRight className="h-4 w-4 shrink-0" /> : <ChevronLeft className="h-4 w-4 shrink-0" />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        </SidebarTooltip>
        {user && (user.role === 'SUPER_ADMIN' || can(user.role, 'settings:manage', user.permissions)) && (
          <SidebarTooltip collapsed={collapsed} label="Settings">
            <Link
              href="/settings"
              aria-label="Settings"
              className={cn(
                'flex w-full items-center rounded-lg py-2.5 text-sm font-medium transition-colors',
                collapsed ? 'justify-center px-2' : 'gap-3 px-3',
                pathname === '/settings'
                  ? 'bg-emerald-600 text-white'
                  : 'text-neutral-400 hover:bg-emerald-950 hover:text-emerald-100 focus-visible:bg-emerald-950 focus-visible:text-emerald-100',
              )}
            >
              <Settings className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Settings</span>}
            </Link>
          </SidebarTooltip>
        )}
        <SidebarTooltip collapsed={collapsed} label="Sign Out">
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Sign Out"
            className={cn(
              'flex w-full items-center rounded-lg py-2.5 text-sm font-medium text-neutral-400 transition-colors hover:bg-red-950/30 hover:text-red-400',
              collapsed ? 'justify-center px-2' : 'gap-3 px-3',
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </SidebarTooltip>
      </div>
      </aside>
    </TooltipProvider>
  );
}

function SidebarTooltip({ collapsed, label, children }: { collapsed: boolean; label: string; children: ReactElement }) {
  if (!collapsed) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
