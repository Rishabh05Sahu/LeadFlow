/*
  Warnings:

  - You are about to drop the column `costPaise` on the `calls` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "calls" DROP COLUMN "costPaise",
ADD COLUMN     "costCurrency" TEXT,
ADD COLUMN     "costMinorUnits" INTEGER;
