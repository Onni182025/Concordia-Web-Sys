'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createMainLocation, createSubLocation, deactivateSubLocation, getLocationSettings, updateSubLocation } from '@/app/actions/location-actions';
import type { InventoryLocation, Role, Warehouse } from '@/lib/erp-types';
import { isSettingsAdministrator } from '@/lib/rbac';
import { useAuth } from '@/hooks/use-auth';
import { toast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Archive, MapPin, Pencil, Plus, Save, X } from 'lucide-react';

export default function LocationsPanel({ role }: { role: Role }) {
  const { user } = useAuth();
  const [locations, setLocations] = useState<InventoryLocation[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [newSubLocation, setNewSubLocation] = useState('');
  const [newLocationName, setNewLocationName] = useState('');
  const [newLocationWarehouse, setNewLocationWarehouse] = useState<Warehouse>('FARM');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const isAdministrator = isSettingsAdministrator(role);
  const selectedLocation = useMemo(() => locations.find(location => location.id === selectedId), [locations, selectedId]);

  const refresh = useCallback(async (preferredId?: string) => {
    if (!user?.id) return;
    const values = await getLocationSettings(user.id);
    setLocations(values);
    setSelectedId(current => {
      const requested = preferredId || current;
      return values.some(location => location.id === requested) ? requested : values[0]?.id || '';
    });
  }, [user?.id]);

  useEffect(() => {
    void refresh().catch(error => toast({
      title: 'Unable to load locations',
      description: error instanceof Error ? error.message : 'Database operation failed.',
      variant: 'destructive',
    })).finally(() => setLoading(false));
  }, [refresh]);

  const saveMainLocation = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user?.id) return;
    setSaving(true);
    try {
      const location = await createMainLocation({ userId: user.id, name: newLocationName, warehouse: newLocationWarehouse });
      setNewLocationName('');
      await refresh(location.id);
      toast({ title: 'Location added', description: `${location.name} is ready for sub-locations.` });
    } catch (error) {
      toast({ title: 'Unable to add location', description: error instanceof Error ? error.message : 'Database operation failed.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const saveSubLocation = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user?.id || !selectedLocation) return;
    setSaving(true);
    try {
      await createSubLocation({ userId: user.id, locationId: selectedLocation.id, name: newSubLocation });
      setNewSubLocation('');
      await refresh(selectedLocation.id);
      toast({ title: 'Sub-location added', description: `Added under ${selectedLocation.name}.` });
    } catch (error) {
      toast({ title: 'Unable to add sub-location', description: error instanceof Error ? error.message : 'Database operation failed.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async (subLocationId: string) => {
    if (!user?.id) return;
    setSaving(true);
    try {
      await updateSubLocation({ userId: user.id, subLocationId, name: editingName });
      setEditingId(null);
      setEditingName('');
      await refresh(selectedId);
      toast({ title: 'Sub-location updated' });
    } catch (error) {
      toast({ title: 'Unable to update sub-location', description: error instanceof Error ? error.message : 'Database operation failed.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async (subLocationId: string, name: string) => {
    if (!user?.id || !window.confirm(`Deactivate ${name}? Existing stock records will be retained.`)) return;
    setSaving(true);
    try {
      await deactivateSubLocation({ userId: user.id, subLocationId });
      await refresh(selectedId);
      toast({ title: 'Sub-location deactivated', description: `${name} is no longer available for new stock entries.` });
    } catch (error) {
      toast({ title: 'Unable to deactivate sub-location', description: error instanceof Error ? error.message : 'Database operation failed.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <Card><CardContent className="p-6 text-sm text-neutral-500">Loading locations…</CardContent></Card>;
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-semibold uppercase tracking-widest text-emerald-600">Settings</p>
        <h1 className="mt-1 flex items-center gap-2 text-3xl font-bold tracking-tight text-neutral-900"><MapPin className="h-7 w-7 text-emerald-600" />Locations</h1>
        <p className="mt-1 text-sm text-neutral-500">manage warehouse locations and sub-locations</p>
      </div>

      {isAdministrator && (
        <Card className="border-emerald-100">
          <CardHeader>
            <CardTitle className="text-base">Add Main Location</CardTitle>
            <CardDescription>Create a warehouse location for another storage room or department.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveMainLocation} className="grid gap-3 sm:grid-cols-[1fr_220px_auto]">
              <Input value={newLocationName} onChange={event => setNewLocationName(event.target.value)} placeholder="Location name" maxLength={100} required />
              <Select value={newLocationWarehouse} onValueChange={value => setNewLocationWarehouse(value as Warehouse)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="FARM">Farm Warehouse</SelectItem>
                  <SelectItem value="ENGINEERING">Engineering Warehouse</SelectItem>
                </SelectContent>
              </Select>
              <Button type="submit" disabled={saving} className="bg-emerald-600 text-white hover:bg-emerald-700"><Plus className="mr-2 h-4 w-4" />Add Location</Button>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
        <Card className="h-fit border-emerald-100">
          <CardHeader><CardTitle>Main Locations</CardTitle><CardDescription>Select a location to view its sub-locations.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {locations.map(location => (
              <button
                key={location.id}
                type="button"
                onClick={() => setSelectedId(location.id)}
                className={`w-full rounded-lg border p-3 text-left transition-colors ${selectedId === location.id ? 'border-emerald-300 bg-emerald-50' : 'border-neutral-200 hover:bg-neutral-50'}`}
              >
                <span className="block font-medium text-neutral-900">{location.name}</span>
                <span className="mt-1 block text-xs text-neutral-500">{location.warehouse === 'FARM' ? 'Farm Warehouse' : 'Engineering Warehouse'}{location.isActive ? '' : ' · Inactive'}</span>
              </button>
            ))}
            {!locations.length && <p className="py-4 text-sm text-neutral-500">No locations are available.</p>}
          </CardContent>
        </Card>

        <Card className="border-emerald-100">
          <CardHeader>
            <CardTitle>{selectedLocation?.name || 'Sub-locations'}</CardTitle>
            <CardDescription>Sub-locations are unique within each main location.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {selectedLocation?.isActive && (
              <form onSubmit={saveSubLocation} className="flex flex-col gap-2 sm:flex-row">
                <Input value={newSubLocation} onChange={event => setNewSubLocation(event.target.value)} placeholder="New sub-location name" maxLength={100} required />
                <Button type="submit" disabled={saving} className="bg-emerald-600 text-white hover:bg-emerald-700"><Plus className="mr-2 h-4 w-4" />Add Sub-location</Button>
              </form>
            )}
            <div className="divide-y rounded-lg border">
              {selectedLocation?.subLocations.map(subLocation => (
                <div key={subLocation.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
                  {editingId === subLocation.id ? (
                    <>
                      <Input value={editingName} onChange={event => setEditingName(event.target.value)} maxLength={100} autoFocus />
                      <div className="flex gap-2">
                        <Button type="button" size="sm" disabled={saving} onClick={() => void saveEdit(subLocation.id)} className="bg-emerald-600 text-white hover:bg-emerald-700"><Save className="mr-1 h-4 w-4" />Save</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => setEditingId(null)}><X className="mr-1 h-4 w-4" />Cancel</Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className={`flex-1 text-sm font-medium ${subLocation.isActive ? 'text-neutral-800' : 'text-neutral-400 line-through'}`}>{subLocation.name}</span>
                      {!subLocation.isActive && <span className="text-xs text-neutral-500">Inactive</span>}
                      {subLocation.isActive && <>
                        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => { setEditingId(subLocation.id); setEditingName(subLocation.name); }}><Pencil className="mr-1 h-4 w-4" />Edit</Button>
                        <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => void deactivate(subLocation.id, subLocation.name)}><Archive className="mr-1 h-4 w-4 text-neutral-500" />Deactivate</Button>
                      </>}
                    </>
                  )}
                </div>
              ))}
              {!selectedLocation?.subLocations.length && <p className="p-4 text-sm text-neutral-500">No sub-locations have been added to this location.</p>}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
