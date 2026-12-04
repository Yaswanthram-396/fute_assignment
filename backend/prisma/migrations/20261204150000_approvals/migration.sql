-- CreateEnum
CREATE TYPE "ApprovalDecision" AS ENUM ('APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "approvals" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "changeId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "decision" "ApprovalDecision" NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "approvals_organisationId_createdAt_idx" ON "approvals"("organisationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "approvals_changeId_key" ON "approvals"("changeId");

-- CreateIndex
CREATE UNIQUE INDEX "changes_id_organisationId_key" ON "changes"("id", "organisationId");

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_changeId_organisationId_fkey" FOREIGN KEY ("changeId", "organisationId") REFERENCES "changes"("id", "organisationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

