/**
 * Formats failed-transaction error & refund guidance copy.
 * Shown ONLY when a transaction fails; clarifies that automatic ₹2 refund applies
 * strictly to AutoPay setup for new users—never full plan prices or old users.
 */
export function formatFailedTransactionMessage(params: {
  baseReason?: string | null;
  isNewUserAutoPayTrial: boolean;
}): string {
  const reason = String(params.baseReason || "").trim();
  const prefix = reason ? `${reason.replace(/\.$/, "")}. ` : "Transaction failed. ";

  if (params.isNewUserAutoPayTrial) {
    return `${prefix}If ₹2 was deducted from your account for this failed AutoPay setup, only the ₹2 AutoPay verification amount will be refunded automatically (only for new users, never full plan prices).`;
  }

  return `${prefix}If an amount was deducted in this failed transaction, automatic ₹2 refunds apply only to AutoPay setup for new users—not to original plan prices or existing users. Any failed commercial bank/UPI debit is reversed by your bank within 5–7 business days.`;
}
