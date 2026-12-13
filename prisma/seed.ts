import { PrismaPg } from "@prisma/adapter-pg";
import {
  AccountStatus,
  AccountType,
  LedgerEntryDirection,
  LedgerTransactionType,
  PrismaClient,
  VerificationStatus,
} from "../generated/prisma/client";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is required to seed the database.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const currencies = ["USD", "EUR", "GBP", "CAD"] as const;
const accountTypes = [
  AccountType.CHECKING,
  AccountType.SAVINGS,
  AccountType.CURRENT,
] as const;
const statuses = [
  AccountStatus.ACTIVE,
  AccountStatus.ACTIVE,
  AccountStatus.RESTRICTED,
  AccountStatus.ACTIVE,
  AccountStatus.CLOSED,
] as const;
const verificationStatuses = [
  VerificationStatus.PENDING,
  VerificationStatus.VERIFIED,
  VerificationStatus.VERIFIED,
  VerificationStatus.REJECTED,
] as const;

async function seedDemoRecords() {
  for (let index = 1; index <= 23; index += 1) {
    const suffix = String(index).padStart(12, "0");
    const userId = `00000000-0000-4000-8000-${suffix}`;
    const accountId = `10000000-0000-4000-8000-${suffix}`;
    const accountNumber = String(9_000_000_000 + index);
    const status = statuses[(index - 1) % statuses.length];
    const verificationStatus =
      verificationStatuses[(index - 1) % verificationStatuses.length];
    const currency = currencies[(index - 1) % currencies.length];
    const accountType = accountTypes[(index - 1) % accountTypes.length];
    const balance = (index * 1250.37).toFixed(2);
    const usage = ((index * 7) % 101).toFixed(2);

    const userData = {
      firstName: "Demo",
      lastName: `Customer ${String(index).padStart(2, "0")}`,
      countryCode: "+1",
      phoneNumber: `202555${String(index + 100).padStart(4, "0")}`,
      dateOfBirth: new Date(Date.UTC(1970 + (index % 30), index % 12, 10)),
      gender: index % 2 === 0 ? "female" : "male",
      country: "United States",
      state: "Demo State",
      city: "Sample City",
      address: `${100 + index} Example Street`,
      zipCode: "10001",
      profileImagePath: null,
    };

    await prisma.user.upsert({
      where: { id: userId },
      create: { id: userId, ...userData },
      update: userData,
    });

    const accountData = {
      userId,
      accountType,
      currency,
      balance,
      spendingLimit: "5000.00",
      rewardPoints: (index * 10).toFixed(2),
      homeLoanBalance: (index * 100).toFixed(2),
      cashCardBalance: (index * 25).toFixed(2),
      autoLoanBalance: (index * 50).toFixed(2),
      spent: (index * 300).toFixed(2),
      percentUsage: usage,
      verificationStatus,
      status,
      statusReason:
        status === AccountStatus.ACTIVE
          ? null
          : `Synthetic demo ${status.toLowerCase()} status.`,
      transferAccess:
        status === AccountStatus.ACTIVE &&
        verificationStatus === VerificationStatus.VERIFIED,
      verificationDocumentPath: null,
      isDemo: true,
    };

    const accountUpdateData = {
      accountNumber,
      userId,
      accountType,
      currency,
      spendingLimit: "5000.00",
      rewardPoints: (index * 10).toFixed(2),
      homeLoanBalance: (index * 100).toFixed(2),
      cashCardBalance: (index * 25).toFixed(2),
      autoLoanBalance: (index * 50).toFixed(2),
      spent: (index * 300).toFixed(2),
      percentUsage: usage,
      verificationStatus,
      status,
      statusReason:
        status === AccountStatus.ACTIVE
          ? null
          : `Synthetic demo ${status.toLowerCase()} status.`,
      transferAccess:
        status === AccountStatus.ACTIVE &&
        verificationStatus === VerificationStatus.VERIFIED,
      verificationDocumentPath: null,
      isDemo: true,
    };

    const account = await prisma.account.upsert({
      where: { id: accountId },
      create: { id: accountId, accountNumber, ...accountData },
      update: accountUpdateData,
      select: { id: true, balance: true },
    });

    const hasLedgerEntries = await prisma.ledgerEntry.findFirst({
      where: { accountId: account.id },
      select: { id: true },
    });

    if (!hasLedgerEntries) {
      await prisma.ledgerTransaction.create({
        data: {
          id: `20000000-0000-4000-8000-${suffix}`,
          type: LedgerTransactionType.DEMO_OPENING_BALANCE,
          reason: "Synthetic demo opening balance.",
          entries: {
            create: {
              accountId: account.id,
              direction: LedgerEntryDirection.CREDIT,
              amount: account.balance,
            },
          },
        },
      });
    }
  }

  console.log("Seeded 23 synthetic demo users and accounts.");
}

seedDemoRecords().finally(async () => {
  await prisma.$disconnect();
});
