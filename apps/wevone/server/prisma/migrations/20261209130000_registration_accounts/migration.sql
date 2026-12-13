CREATE TABLE "EmailVerification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" DATETIME,
    "registrationTokenHash" TEXT,
    "registrationTokenExpiresAt" DATETIME,
    "consumedAt" DATETIME
);

CREATE TABLE "ResidentApplication" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "pendingEmail" TEXT,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "houseNumber" TEXT NOT NULL,
    "reservedHouseNumber" TEXT,
    "passwordHash" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" DATETIME,
    "reviewedById" TEXT
);

PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Household" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "block" TEXT,
    "lot" TEXT,
    "houseNumber" TEXT NOT NULL,
    "residentId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Household_residentId_fkey" FOREIGN KEY ("residentId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Household" ("block", "createdAt", "houseNumber", "id", "lot", "residentId")
SELECT "block", "createdAt", "houseNumber", "id", "lot", "residentId" FROM "Household";
DROP TABLE "Household";
ALTER TABLE "new_Household" RENAME TO "Household";
CREATE UNIQUE INDEX "Household_houseNumber_key" ON "Household"("houseNumber");
CREATE UNIQUE INDEX "Household_residentId_key" ON "Household"("residentId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

CREATE UNIQUE INDEX "EmailVerification_email_key" ON "EmailVerification"("email");
CREATE UNIQUE INDEX "EmailVerification_registrationTokenHash_key" ON "EmailVerification"("registrationTokenHash");
CREATE UNIQUE INDEX "ResidentApplication_pendingEmail_key" ON "ResidentApplication"("pendingEmail");
CREATE UNIQUE INDEX "ResidentApplication_reservedHouseNumber_key" ON "ResidentApplication"("reservedHouseNumber");
CREATE INDEX "ResidentApplication_status_createdAt_idx" ON "ResidentApplication"("status", "createdAt");
