ALTER TABLE "Product"
ADD COLUMN "sourceAvailable" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "sourceUpdatedAt" TIMESTAMP(3),
ADD COLUMN "sourceImageVersion" TEXT;
