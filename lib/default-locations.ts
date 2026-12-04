import type { Prisma } from '@prisma/client';

const defaults = [
  {
    name: 'Farm Warehouse',
    warehouse: 'FARM' as const,
    subLocations: ['Container Van', 'Farm Warehouse (SC)'],
  },
  {
    name: 'Engineering Warehouse',
    warehouse: 'ENGINEERING' as const,
    subLocations: ['Eng. Warehouse', 'Fabrication Area', "Eng. Manager's Office", 'Farm Warehouse (SC)'],
  },
];

export async function ensureDefaultLocations(client: Pick<Prisma.TransactionClient, 'location' | 'subLocation'>) {
  for (const value of defaults) {
    const location = await client.location.upsert({
      where: { warehouse_normalizedName: { warehouse: value.warehouse, normalizedName: value.name.toLowerCase() } },
      update: {},
      create: { name: value.name, normalizedName: value.name.toLowerCase(), warehouse: value.warehouse },
    });
    for (const name of value.subLocations) {
      await client.subLocation.upsert({
        where: { locationId_normalizedName: { locationId: location.id, normalizedName: name.toLowerCase() } },
        update: {},
        create: { locationId: location.id, name, normalizedName: name.toLowerCase() },
      });
    }
  }
}
