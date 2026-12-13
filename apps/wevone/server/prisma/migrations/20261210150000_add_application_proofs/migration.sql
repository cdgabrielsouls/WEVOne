CREATE TABLE "ResidentApplicationProof" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "data" BLOB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ResidentApplicationProof_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "ResidentApplication" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ResidentApplicationProof_applicationId_idx" ON "ResidentApplicationProof"("applicationId");
