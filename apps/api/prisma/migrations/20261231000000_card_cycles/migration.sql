-- Credit card billing cycles: the window the statement falls in, the payment due day, and the
-- statement dates the person has confirmed.
ALTER TABLE "Account"
  ADD COLUMN "statementWindowStartDay" INTEGER,
  ADD COLUMN "statementWindowEndDay" INTEGER,
  ADD COLUMN "paymentDueDay" INTEGER,
  ADD COLUMN "statementDates" TEXT[] DEFAULT ARRAY[]::TEXT[];
