UPDATE "User"
SET "resellerStatus" = 'APPROVED'
WHERE "role" = 'RESELLER'
  AND "resellerStatus" = 'PENDING';
