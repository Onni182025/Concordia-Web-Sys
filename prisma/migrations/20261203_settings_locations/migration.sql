CREATE TABLE "Location" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  "warehouse" "Warehouse" NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SubLocation" (
  "id" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "normalizedName" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SubLocation_pkey" PRIMARY KEY ("id")
);

INSERT INTO "Location" ("id", "name", "normalizedName", "warehouse", "isActive", "createdAt", "updatedAt")
VALUES
  ('00000000-0000-4000-8000-000000000001', 'Farm Warehouse', 'farm warehouse', 'FARM', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('00000000-0000-4000-8000-000000000002', 'Engineering Warehouse', 'engineering warehouse', 'ENGINEERING', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

INSERT INTO "SubLocation" ("id", "locationId", "name", "normalizedName", "isActive", "createdAt", "updatedAt")
VALUES
  ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'Container Van', 'container van', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 'Farm Warehouse (SC)', 'farm warehouse (sc)', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000002', 'Eng. Warehouse', 'eng. warehouse', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000002', 'Fabrication Area', 'fabrication area', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('00000000-0000-4000-8000-000000000023', '00000000-0000-4000-8000-000000000002', 'Eng. Manager''s Office', 'eng. manager''s office', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('00000000-0000-4000-8000-000000000024', '00000000-0000-4000-8000-000000000002', 'Farm Warehouse (SC)', 'farm warehouse (sc)', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

CREATE UNIQUE INDEX "Location_warehouse_normalizedName_key" ON "Location" ("warehouse", "normalizedName");
CREATE UNIQUE INDEX "SubLocation_locationId_normalizedName_key" ON "SubLocation" ("locationId", "normalizedName");
CREATE INDEX "Location_warehouse_isActive_idx" ON "Location" ("warehouse", "isActive");
CREATE INDEX "SubLocation_locationId_isActive_idx" ON "SubLocation" ("locationId", "isActive");

ALTER TABLE "WarehouseStock" ADD COLUMN "subLocationId" TEXT;

WITH legacy_sub_locations AS (
  SELECT DISTINCT ON (location."id", lower(COALESCE(NULLIF(BTRIM(stock."subLocation"), ''), 'Unspecified')))
    location."id" AS "locationId",
    COALESCE(NULLIF(BTRIM(stock."subLocation"), ''), 'Unspecified') AS "name",
    lower(COALESCE(NULLIF(BTRIM(stock."subLocation"), ''), 'Unspecified')) AS "normalizedName"
  FROM "WarehouseStock" stock
  JOIN "Location" location ON location."warehouse" = stock."warehouse"
  ORDER BY location."id", lower(COALESCE(NULLIF(BTRIM(stock."subLocation"), ''), 'Unspecified')), stock."subLocation"
)
INSERT INTO "SubLocation" ("id", "locationId", "name", "normalizedName", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, legacy."locationId", legacy."name", legacy."normalizedName", true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM legacy_sub_locations legacy
WHERE NOT EXISTS (
  SELECT 1
  FROM "SubLocation" sub_location
  WHERE sub_location."locationId" = legacy."locationId"
    AND sub_location."normalizedName" = legacy."normalizedName"
);

UPDATE "WarehouseStock" stock
SET "subLocationId" = sub_location."id"
FROM "Location" location
JOIN "SubLocation" sub_location ON sub_location."locationId" = location."id"
WHERE location."warehouse" = stock."warehouse"
  AND lower(sub_location."name") = lower(COALESCE(NULLIF(BTRIM(stock."subLocation"), ''), 'Unspecified'));

ALTER TABLE "WarehouseStock" ALTER COLUMN "subLocationId" SET NOT NULL;
DROP INDEX "WarehouseStock_itemId_warehouse_key";
CREATE UNIQUE INDEX "WarehouseStock_itemId_subLocationId_key" ON "WarehouseStock" ("itemId", "subLocationId");

ALTER TABLE "WarehouseStock"
  ADD CONSTRAINT "WarehouseStock_subLocationId_fkey"
  FOREIGN KEY ("subLocationId") REFERENCES "SubLocation"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SubLocation"
  ADD CONSTRAINT "SubLocation_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "Location"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

