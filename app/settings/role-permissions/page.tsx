import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/app/actions/auth-actions';
import { isSettingsAdministrator } from '@/lib/rbac';

export default async function RolePermissionsSettingsPage() {
  const user = await getCurrentUser();
  if (!user || !isSettingsAdministrator(user.role)) redirect('/settings?tab=locations');
  redirect('/settings?tab=permissions');
}
