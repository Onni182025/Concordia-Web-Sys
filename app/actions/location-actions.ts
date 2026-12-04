'use server';

import { prisma } from '@/src/lib/prisma';
import { isSettingsAdministrator, warehouseForRole } from '@/lib/rbac';
import { requireLocationsAccess, requirePermission } from '@/lib/rbac-server';
import type { InventoryLocation, Warehouse } from '@/lib/erp-types';
import { ensureDefaultLocations } from '@/lib/default-locations';

const locationInclude = {
  subLocations: { orderBy: { name: 'asc' as const } },
};

function locationDto(value: {
  id: string;
  name: string;
  warehouse: Warehouse;
  isActive: boolean;
  subLocations: Array<{ id: string; name: string; isActive: boolean }>;
}): InventoryLocation {
  return {
    id: value.id,
    name: value.name,
    warehouse: value.warehouse,
    isActive: value.isActive,
    subLocations: value.subLocations.map(({ id, name, isActive }) => ({ id, name, isActive })),
  };
}

export async function getLocationSettings(userId: string) {
  const actor = await requireLocationsAccess(userId);
  await prisma.$transaction(tx => ensureDefaultLocations(tx));
  const warehouse = isSettingsAdministrator(actor.role) ? undefined : warehouseForRole(actor.role) || undefined;
  const locations = await prisma.location.findMany({
    where: warehouse ? { warehouse } : undefined,
    include: locationInclude,
    orderBy: [{ warehouse: 'asc' }, { name: 'asc' }],
  });
  return locations.map(locationDto);
}

export async function getInventoryLocations(userId: string) {
  const actor = await requirePermission(userId, 'inventory:view');
  await prisma.$transaction(tx => ensureDefaultLocations(tx));
  const warehouse = warehouseForRole(actor.role) || undefined;
  const locations = await prisma.location.findMany({
    where: { isActive: true, ...(warehouse ? { warehouse } : {}) },
    include: { subLocations: { where: { isActive: true }, orderBy: { name: 'asc' } } },
    orderBy: [{ warehouse: 'asc' }, { name: 'asc' }],
  });
  return locations.map(locationDto);
}

export async function createMainLocation(input: { userId: string; name: string; warehouse: Warehouse }) {
  const actor = await requireLocationsAccess(input.userId);
  if (!isSettingsAdministrator(actor.role)) throw new Error('Only Admin and Super Admin can add main locations.');
  const name = input.name.trim();
  if (!name) throw new Error('A location name is required.');
  if (name.length > 100) throw new Error('Location names must be 100 characters or fewer.');
  if (input.warehouse !== 'FARM' && input.warehouse !== 'ENGINEERING') throw new Error('Select a valid warehouse.');
  const duplicate = await prisma.location.findFirst({
    where: { warehouse: input.warehouse, normalizedName: name.toLowerCase() },
    select: { id: true },
  });
  if (duplicate) throw new Error('A location with this name already exists in the selected warehouse.');
  try {
    return locationDto(await prisma.location.create({
      data: { name, normalizedName: name.toLowerCase(), warehouse: input.warehouse },
      include: locationInclude,
    }));
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      throw new Error('A location with this name already exists in the selected warehouse.');
    }
    throw error;
  }
}

export async function createSubLocation(input: { userId: string; locationId: string; name: string }) {
  const name = input.name.trim();
  if (!name) throw new Error('A sub-location name is required.');
  if (name.length > 100) throw new Error('Sub-location names must be 100 characters or fewer.');
  const location = await prisma.location.findUnique({ where: { id: input.locationId }, select: { id: true, warehouse: true, isActive: true } });
  if (!location || !location.isActive) throw new Error('Select an active main location.');
  await requireLocationsAccess(input.userId, location.warehouse);
  const duplicate = await prisma.subLocation.findFirst({
    where: { locationId: location.id, normalizedName: name.toLowerCase() },
    select: { id: true },
  });
  if (duplicate) throw new Error('A sub-location with this name already exists under this location.');
  try {
    return await prisma.subLocation.create({ data: { locationId: location.id, name, normalizedName: name.toLowerCase() } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      throw new Error('A sub-location with this name already exists under this location.');
    }
    throw error;
  }
}

export async function updateSubLocation(input: { userId: string; subLocationId: string; name: string }) {
  const name = input.name.trim();
  if (!name) throw new Error('A sub-location name is required.');
  if (name.length > 100) throw new Error('Sub-location names must be 100 characters or fewer.');
  const current = await prisma.subLocation.findUnique({
    where: { id: input.subLocationId },
    select: { id: true, locationId: true, location: { select: { warehouse: true } } },
  });
  if (!current) throw new Error('The sub-location no longer exists.');
  await requireLocationsAccess(input.userId, current.location.warehouse);
  const duplicate = await prisma.subLocation.findFirst({
    where: { locationId: current.locationId, id: { not: current.id }, normalizedName: name.toLowerCase() },
    select: { id: true },
  });
  if (duplicate) throw new Error('A sub-location with this name already exists under this location.');
  try {
    return await prisma.$transaction(async tx => {
      const updated = await tx.subLocation.update({ where: { id: current.id }, data: { name, normalizedName: name.toLowerCase() } });
      await tx.warehouseStock.updateMany({ where: { subLocationId: current.id }, data: { subLocation: name } });
      return updated;
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      throw new Error('A sub-location with this name already exists under this location.');
    }
    throw error;
  }
}

export async function deactivateSubLocation(input: { userId: string; subLocationId: string }) {
  const current = await prisma.subLocation.findUnique({
    where: { id: input.subLocationId },
    select: { id: true, location: { select: { warehouse: true } } },
  });
  if (!current) throw new Error('The sub-location no longer exists.');
  await requireLocationsAccess(input.userId, current.location.warehouse);
  return prisma.subLocation.update({ where: { id: current.id }, data: { isActive: false } });
}
