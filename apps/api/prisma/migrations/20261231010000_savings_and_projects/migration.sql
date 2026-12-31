-- CreateEnum
CREATE TYPE "ProjectKind" AS ENUM ('TRIP', 'PURCHASE', 'BUILD', 'OTHER');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('ACTIVE', 'CLOSED');

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "oneOff" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "projectId" UUID,
ADD COLUMN     "projectStage" TEXT;

-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN     "alertCycleKey" TEXT,
ADD COLUMN     "alertEveryPayment" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "alertLevel" TEXT NOT NULL DEFAULT 'ok',
ADD COLUMN     "alertOn" DATE,
ADD COLUMN     "alertReminders" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "alertSensitivity" TEXT NOT NULL DEFAULT 'BALANCED',
ADD COLUMN     "alertSpentPaise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cycleStartDay" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "monthlyIncomePaise" INTEGER,
ADD COLUMN     "savingsDeadlineMonth" TEXT,
ADD COLUMN     "savingsSavedPaise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "savingsTargetPaise" INTEGER;

-- CreateTable
CREATE TABLE "Project" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "ProjectKind" NOT NULL DEFAULT 'PURCHASE',
    "status" "ProjectStatus" NOT NULL DEFAULT 'ACTIVE',
    "budgetPaise" INTEGER,
    "startDate" DATE,
    "endDate" DATE,
    "autoTagByDate" BOOLEAN NOT NULL DEFAULT false,
    "countsTowardBudget" BOOLEAN NOT NULL DEFAULT false,
    "stages" JSONB NOT NULL DEFAULT '[]',
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "editedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastDeviceId" UUID,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Project_userId_updatedAt_id_idx" ON "Project"("userId", "updatedAt", "id");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

