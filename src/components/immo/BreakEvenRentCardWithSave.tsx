"use client";

import { BreakEvenRentCard } from "@/components/immo/BreakEvenRentCard";

interface WrapperProps {
  currentMonthlyIncomeEur: number;
  monthlyLoanRateEur: number;
  monthlyOperatingExpenseEur: number;
  monthlyReserveBufferEur: number;
  annualizedOperatingExpenseEur?: number;
  lastMonthIncomeEur?: number;
  basisMonths?: number;
  retainedByManagementEur?: number;
  hoaAndManagementFeeEur?: number;
  opexIncludesHoaAndFee?: boolean;
  onSaveBuffer: (value: number) => Promise<void>;
}

export function BreakEvenRentCardWithSave(props: WrapperProps) {
  return <BreakEvenRentCard {...props} />;
}