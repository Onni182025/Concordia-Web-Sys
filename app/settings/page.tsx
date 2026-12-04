import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/app/actions/auth-actions';
import { canAccessSettings, isSettingsAdministrator } from '@/lib/rbac';
import SettingsClient from './settings-client';

type SettingsTab = 'series' | 'permissions' | 'locations';

export default async function SettingsPage({ searchParams }: { searchParams?: { tab?: string } }) {
  const user = await getCurrentUser();
  if (!user || !canAccessSettings(user.role)) redirect('/login');

  const requestedTab = searchParams?.tab;
  const tab: SettingsTab = requestedTab === 'series' || requestedTab === 'permissions' || requestedTab === 'locations'
    ? requestedTab
    : isSettingsAdministrator(user.role)
      ? 'series'
      : 'locations';
  if (!isSettingsAdministrator(user.role) && tab !== 'locations') redirect('/settings?tab=locations');

  return <SettingsClient initialTab={tab} role={user.role} />;
}
