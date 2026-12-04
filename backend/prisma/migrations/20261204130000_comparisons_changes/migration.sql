-- CreateEnum
CREATE TYPE "ComparisonStatus" AS ENUM ('PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ChangeType" AS ENUM ('CHANGED', 'ADDED', 'REMOVED');

-- CreateEnum
CREATE TYPE "ChangeStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "Department" AS ENUM ('MARKETING', 'SALES', 'OPERATIONS', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "Confidence" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateTable
CREATE TABLE "comparisons" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "oldDocumentId" TEXT NOT NULL,
    "newDocumentId" TEXT NOT NULL,
    "status" "ComparisonStatus" NOT NULL DEFAULT 'PROCESSING',
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "aiModel" TEXT,
    "promptTokens" INTEGER,
    "completionTokens" INTEGER,
    "latencyMs" INTEGER,
    "unchangedFields" JSONB NOT NULL DEFAULT '[]',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "comparisons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "changes" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "comparisonId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "fieldName" TEXT NOT NULL,
    "changeType" "ChangeType" NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "oldEvidence" TEXT,
    "newEvidence" TEXT,
    "affectedDepartment" "Department" NOT NULL,
    "businessImpact" TEXT NOT NULL,
    "suggestedAction" TEXT NOT NULL,
    "impactInferred" BOOLEAN NOT NULL,
    "confidence" "Confidence" NOT NULL,
    "uncertaintyNote" TEXT,
    "status" "ChangeStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "comparisons_organisationId_projectId_createdAt_idx" ON "comparisons"("organisationId", "projectId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "comparisons_oldDocumentId_newDocumentId_key" ON "comparisons"("oldDocumentId", "newDocumentId");

-- CreateIndex
CREATE UNIQUE INDEX "comparisons_id_organisationId_key" ON "comparisons"("id", "organisationId");

-- CreateIndex
CREATE INDEX "changes_organisationId_status_idx" ON "changes"("organisationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "changes_comparisonId_fieldKey_key" ON "changes"("comparisonId", "fieldKey");

-- CreateIndex
CREATE UNIQUE INDEX "documents_id_projectId_key" ON "documents"("id", "projectId");

-- AddForeignKey
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_projectId_organisationId_fkey" FOREIGN KEY ("projectId", "organisationId") REFERENCES "projects"("id", "organisationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_oldDocumentId_projectId_fkey" FOREIGN KEY ("oldDocumentId", "projectId") REFERENCES "documents"("id", "projectId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_newDocumentId_projectId_fkey" FOREIGN KEY ("newDocumentId", "projectId") REFERENCES "documents"("id", "projectId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comparisons" ADD CONSTRAINT "comparisons_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "changes" ADD CONSTRAINT "changes_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "changes" ADD CONSTRAINT "changes_comparisonId_organisationId_fkey" FOREIGN KEY ("comparisonId", "organisationId") REFERENCES "comparisons"("id", "organisationId") ON DELETE RESTRICT ON UPDATE CASCADE;

