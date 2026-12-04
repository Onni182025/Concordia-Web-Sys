-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SUPER_ADMIN', 'ADMIN', 'ACCOUNTING', 'FARM_WH_SUPERVISOR', 'FARM_WH_PERSONNEL', 'ENGINEERING_SUPERVISOR', 'ENGINEERING_WH_PERSONNEL', 'SALES_MANAGER', 'EGG_ROOM_SUPERVISOR', 'SALES_SUPERVISOR', 'ADMIN_SUPERVISOR', 'HR_SUPERVISOR', 'MARKETING_SUPERVISOR', 'PROCESS_ENGINEER', 'EGG_ROOM_STAFF', 'SALES_STAFF', 'ADMIN_STAFF', 'HR_ASSISTANT', 'MARKETING_OFFICER', 'MARKETING_STAFF', 'PROCESS_ANALYST', 'STAFF');

-- CreateEnum
CREATE TYPE "Warehouse" AS ENUM ('ENGINEERING', 'FARM');

-- CreateEnum
CREATE TYPE "RequestType" AS ENUM ('MRRF', 'EPRF');

-- CreateEnum
CREATE TYPE "Priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "WorkOrderStatus" AS ENUM ('PENDING', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MRSStatus" AS ENUM ('PENDING', 'APPROVED', 'ISSUED', 'FULFILLED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PurposeCategory" AS ENUM ('REPAIR', 'FABRICATION', 'CONSUMABLE', 'SPARE_PARTS', 'OTHER');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('RECEIVING', 'ISSUANCE', 'RESTOCK', 'ADJUSTMENT', 'TRANSFER');

-- CreateEnum
CREATE TYPE "PurchaseRequisitionStatus" AS ENUM ('PENDING', 'APPROVED', 'ORDERED', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DocumentSeriesType" AS ENUM ('WORK_ORDER', 'MRS', 'RECEIVING');

-- CreateEnum
CREATE TYPE "ReceivingAttachmentType" AS ENUM ('DELIVERY_RECEIPT', 'INVOICE');

-- CreateTable
CREATE TABLE "DocumentSeries" (
    "type" "DocumentSeriesType" NOT NULL,
    "prefix" TEXT NOT NULL,
    "nextNumber" INTEGER NOT NULL DEFAULT 1,
    "padding" INTEGER NOT NULL DEFAULT 4,
    "yearFormat" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentSeries_pkey" PRIMARY KEY ("type")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'STAFF',
    "department" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "id" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "permission" VARCHAR(64) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginRateLimit" (
    "key" CHAR(64) NOT NULL,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "windowStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "blockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginRateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Item" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockTransfer" (
    "id" TEXT NOT NULL,
    "transferNo" TEXT NOT NULL,
    "mrsNo" TEXT,
    "prPoNo" TEXT,
    "mirrNo" TEXT,
    "transferredFrom" "Warehouse" NOT NULL,
    "transferredTo" "Warehouse" NOT NULL,
    "dateTransferred" TIMESTAMP(3) NOT NULL,
    "modeOfTransport" TEXT,
    "performedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockTransferItem" (
    "id" TEXT NOT NULL,
    "transferId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" TEXT NOT NULL,

    CONSTRAINT "StockTransferItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseStock" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "warehouse" "Warehouse" NOT NULL,
    "subLocation" TEXT NOT NULL DEFAULT 'Unspecified',
    "quantity" DECIMAL(12,3) NOT NULL DEFAULT 0.0,
    "minStockLevel" DECIMAL(12,3) NOT NULL DEFAULT 5.0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WarehouseStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrder" (
    "id" TEXT NOT NULL,
    "woNumber" TEXT NOT NULL,
    "type" "RequestType" NOT NULL,
    "dateRequested" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dateNeeded" TIMESTAMP(3) NOT NULL,
    "department" TEXT NOT NULL,
    "machineEquipment" TEXT NOT NULL,
    "areaBuilding" TEXT NOT NULL,
    "specification" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priority" "Priority" NOT NULL DEFAULT 'MEDIUM',
    "requestedBy" TEXT NOT NULL,
    "status" "WorkOrderStatus" NOT NULL DEFAULT 'PENDING',
    "cancelledBy" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "editedBy" TEXT,
    "editedAt" TIMESTAMP(3),
    "disapprovedBy" TEXT,
    "disapprovedAt" TIMESTAMP(3),
    "disapproveReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkOrderItem" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "quantityNeeded" DECIMAL(12,3) NOT NULL,
    "quantityIssued" DECIMAL(12,3) NOT NULL DEFAULT 0.0,

    CONSTRAINT "WorkOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MRS" (
    "id" TEXT NOT NULL,
    "mrsNumber" TEXT NOT NULL,
    "workOrderId" TEXT,
    "purposeCategory" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "dateRequested" TIMESTAMP(3) NOT NULL,
    "dateNeeded" TIMESTAMP(3) NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "preparedBy" TEXT NOT NULL,
    "status" "MRSStatus" NOT NULL DEFAULT 'PENDING',
    "cancelledBy" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "editedBy" TEXT,
    "editedAt" TIMESTAMP(3),
    "disapprovedBy" TEXT,
    "disapprovedAt" TIMESTAMP(3),
    "disapproveReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MRS_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MRSItem" (
    "id" TEXT NOT NULL,
    "mrsId" TEXT NOT NULL,
    "itemId" TEXT,
    "customItemName" TEXT,
    "description" TEXT,
    "unit" TEXT,
    "purpose" TEXT,
    "notInInventory" BOOLEAN NOT NULL DEFAULT false,
    "purchaseRequestStatus" TEXT,
    "quantityRequested" DECIMAL(12,3) NOT NULL,
    "quantityApproved" DECIMAL(12,3) NOT NULL DEFAULT 0.0,
    "quantityIssued" DECIMAL(12,3) NOT NULL DEFAULT 0.0,

    CONSTRAINT "MRSItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receiving" (
    "id" TEXT NOT NULL,
    "rrNumber" TEXT NOT NULL,
    "drNumber" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "warehouse" "Warehouse" NOT NULL,
    "receivedBy" TEXT NOT NULL,
    "receivedDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "drFileUrl" TEXT,
    "invoiceFileUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Receiving_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceivingAttachment" (
    "id" TEXT NOT NULL,
    "receivingId" TEXT NOT NULL,
    "type" "ReceivingAttachmentType" NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReceivingAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceivingItem" (
    "id" TEXT NOT NULL,
    "receivingId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "qtyReceived" DECIMAL(12,3) NOT NULL,
    "unitCost" DECIMAL(12,2) NOT NULL DEFAULT 0.0,

    CONSTRAINT "ReceivingItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseRequisition" (
    "id" TEXT NOT NULL,
    "prNumber" TEXT NOT NULL,
    "mrsItemId" TEXT,
    "requestedBy" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "status" "PurchaseRequisitionStatus" NOT NULL DEFAULT 'PENDING',
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseRequisition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "warehouse" "Warehouse" NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "quantityAfter" DECIMAL(12,3) NOT NULL,
    "type" "MovementType" NOT NULL,
    "referenceId" TEXT NOT NULL,
    "referenceType" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "documentNumber" TEXT,
    "supplier" TEXT,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_employeeId_key" ON "User"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "RolePermission_role_enabled_idx" ON "RolePermission"("role", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "RolePermission_role_permission_key" ON "RolePermission"("role", "permission");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_createdAt_idx" ON "AuditLog"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_createdAt_idx" ON "AuditLog"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Item_code_key" ON "Item"("code");

-- CreateIndex
CREATE UNIQUE INDEX "StockTransfer_transferNo_key" ON "StockTransfer"("transferNo");

-- CreateIndex
CREATE INDEX "WarehouseStock_warehouse_itemId_idx" ON "WarehouseStock"("warehouse", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseStock_itemId_warehouse_key" ON "WarehouseStock"("itemId", "warehouse");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrder_woNumber_key" ON "WorkOrder"("woNumber");

-- CreateIndex
CREATE INDEX "WorkOrder_status_createdAt_idx" ON "WorkOrder"("status", "createdAt");

-- CreateIndex
CREATE INDEX "WorkOrderItem_workOrderId_itemId_idx" ON "WorkOrderItem"("workOrderId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "MRS_mrsNumber_key" ON "MRS"("mrsNumber");

-- CreateIndex
CREATE INDEX "MRS_workOrderId_status_createdAt_idx" ON "MRS"("workOrderId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "MRS_status_createdAt_idx" ON "MRS"("status", "createdAt");

-- CreateIndex
CREATE INDEX "MRSItem_mrsId_itemId_idx" ON "MRSItem"("mrsId", "itemId");

-- CreateIndex
CREATE INDEX "MRSItem_itemId_idx" ON "MRSItem"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "Receiving_rrNumber_key" ON "Receiving"("rrNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ReceivingAttachment_receivingId_type_key" ON "ReceivingAttachment"("receivingId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequisition_prNumber_key" ON "PurchaseRequisition"("prNumber");

-- CreateIndex
CREATE INDEX "StockMovement_itemId_createdAt_idx" ON "StockMovement"("itemId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_warehouse_createdAt_idx" ON "StockMovement"("warehouse", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_type_createdAt_idx" ON "StockMovement"("type", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_createdAt_idx" ON "StockMovement"("createdAt");

-- AddForeignKey
ALTER TABLE "StockTransferItem" ADD CONSTRAINT "StockTransferItem_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "StockTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockTransferItem" ADD CONSTRAINT "StockTransferItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarehouseStock" ADD CONSTRAINT "WarehouseStock_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderItem" ADD CONSTRAINT "WorkOrderItem_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrderItem" ADD CONSTRAINT "WorkOrderItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MRS" ADD CONSTRAINT "MRS_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MRSItem" ADD CONSTRAINT "MRSItem_mrsId_fkey" FOREIGN KEY ("mrsId") REFERENCES "MRS"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MRSItem" ADD CONSTRAINT "MRSItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivingAttachment" ADD CONSTRAINT "ReceivingAttachment_receivingId_fkey" FOREIGN KEY ("receivingId") REFERENCES "Receiving"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivingItem" ADD CONSTRAINT "ReceivingItem_receivingId_fkey" FOREIGN KEY ("receivingId") REFERENCES "Receiving"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivingItem" ADD CONSTRAINT "ReceivingItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequisition" ADD CONSTRAINT "PurchaseRequisition_mrsItemId_fkey" FOREIGN KEY ("mrsItemId") REFERENCES "MRSItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
