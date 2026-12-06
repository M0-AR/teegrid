import { inArray } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { ledgerAccounts, ledgerEntries } from "../db/schema.js";
import { badRequest } from "./errors.js";

export type LedgerLine = {
  accountCode: string;
  debitCents?: number;
  creditCents?: number;
};

export type LedgerInput = {
  tenantId: string;
  transactionId: string;
  lines: LedgerLine[];
  memo?: string;
  referenceType?: string;
  referenceId?: string;
};

export async function postLedger(tx: Tx, input: LedgerInput): Promise<void> {
  const lines = input.lines.filter(
    (line) => (line.debitCents ?? 0) > 0 || (line.creditCents ?? 0) > 0,
  );

  if (lines.length === 0) {
    return;
  }

  let debits = 0;
  let credits = 0;

  for (const line of lines) {
    const debit = line.debitCents ?? 0;
    const credit = line.creditCents ?? 0;

    if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0)) {
      throw badRequest("Each ledger line must have exactly one of debit or credit");
    }

    debits += debit;
    credits += credit;
  }

  if (debits !== credits) {
    throw badRequest("Ledger transaction is not balanced");
  }

  const codes = [...new Set(lines.map((line) => line.accountCode))];
  const accounts = await tx
    .select({ id: ledgerAccounts.id, code: ledgerAccounts.code })
    .from(ledgerAccounts)
    .where(inArray(ledgerAccounts.code, codes));

  const byCode = new Map(accounts.map((account) => [account.code, account.id]));

  for (const code of codes) {
    if (!byCode.has(code)) {
      throw badRequest(`Missing ledger account ${code}`);
    }
  }

  await tx.insert(ledgerEntries).values(
    lines.map((line) => ({
      tenantId: input.tenantId,
      transactionId: input.transactionId,
      accountId: byCode.get(line.accountCode) as string,
      debitCents: line.debitCents ?? 0,
      creditCents: line.creditCents ?? 0,
      memo: input.memo ?? null,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
    })),
  );
}
