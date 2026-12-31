import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "./currency.ts";

export const uuidV4Schema = z
  .string()
  .uuid("유효한 UUID 형식이어야 합니다.");

export const currencyCodeSchema = z.enum(SUPPORTED_CURRENCIES);

export const positiveMinorAmountSchema = z
  .number({
    invalid_type_error: "금액은 숫자여야 합니다.",
    required_error: "금액이 필요합니다.",
  })
  .finite("NaN 또는 무한대는 허용되지 않습니다.")
  .int("금액은 통화 최소 단위 정수여야 합니다.")
  .positive("금액은 0보다 커야 합니다.")
  .max(Number.MAX_SAFE_INTEGER, "허용 범위를 초과한 금액입니다.");

export const nonNegativeMinorAmountSchema = z
  .number({ invalid_type_error: "금액은 숫자여야 합니다." })
  .finite("NaN 또는 무한대는 허용되지 않습니다.")
  .int("금액은 통화 최소 단위 정수여야 합니다.")
  .nonnegative("음수 금액은 허용되지 않습니다.")
  .max(Number.MAX_SAFE_INTEGER, "허용 범위를 초과한 금액입니다.");

const equalSplitSchema = z.object({
  splitType: z.literal("equal"),
  participantIds: z.array(uuidV4Schema).min(1, "정산 참여자는 최소 1명 이상이어야 합니다."),
});

const exactSplitSchema = z.object({
  splitType: z.literal("exact"),
  splits: z
    .array(z.object({ memberId: uuidV4Schema, amountMinor: nonNegativeMinorAmountSchema }))
    .min(1, "정산 참여자는 최소 1명 이상이어야 합니다."),
});

const percentageSplitSchema = z.object({
  splitType: z.literal("percentage"),
  splits: z
    .array(
      z.object({
        memberId: uuidV4Schema,
        percent: z
          .number({ invalid_type_error: "비율은 숫자여야 합니다." })
          .finite("유효한 비율이어야 합니다.")
          .int("비율은 정수 퍼센트(1~100)여야 합니다.")
          .min(1, "비율은 1% 이상이어야 합니다.")
          .max(100, "비율은 100%를 넘을 수 없습니다."),
      })
    )
    .min(1, "정산 참여자는 최소 1명 이상이어야 합니다."),
});

const baseExpenseFields = z.object({
  id: uuidV4Schema.optional(),
  tripId: uuidV4Schema,
  title: z.string().trim().min(1, "항목명을 입력해 주세요.").max(120),
  currency: currencyCodeSchema,
  totalMinor: positiveMinorAmountSchema,
  payerId: uuidV4Schema,
  paidAt: z.string().datetime().optional(),
});

function hasDuplicates(ids: string[]): boolean {
  return new Set(ids).size !== ids.length;
}

export const createExpenseInputSchema = z
  .discriminatedUnion("splitType", [
    baseExpenseFields.merge(equalSplitSchema),
    baseExpenseFields.merge(exactSplitSchema),
    baseExpenseFields.merge(percentageSplitSchema),
  ])
  .superRefine((data, ctx) => {
    if (data.splitType === "equal") {
      if (hasDuplicates(data.participantIds)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["participantIds"],
          message: "중복된 참여자가 포함되어 있습니다.",
        });
      }
      return;
    }

    if (hasDuplicates(data.splits.map((s) => s.memberId))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["splits"],
        message: "중복된 참여자가 포함되어 있습니다.",
      });
    }

    if (data.splitType === "exact") {
      if (
        !Number.isSafeInteger(data.totalMinor) ||
        data.splits.some((s) => !Number.isSafeInteger(s.amountMinor))
      ) {
        return;
      }
      const sum = data.splits.reduce((acc, s) => acc + BigInt(s.amountMinor), 0n);
      if (sum !== BigInt(data.totalMinor)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["splits"],
          message: `직접 입력 합계(${sum})가 영수증 총액(${data.totalMinor})과 일치하지 않습니다.`,
        });
      }
    }

    if (data.splitType === "percentage") {
      const pctSum = data.splits.reduce((acc, s) => acc + s.percent, 0);
      if (pctSum !== 100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["splits"],
          message: `비율 합계(${pctSum}%)는 정확히 100%여야 합니다.`,
        });
      }
    }
  });

export type CreateExpenseInput = z.infer<typeof createExpenseInputSchema>;

export const expenseRecordSchema = z.object({
  id: uuidV4Schema,
  tripId: uuidV4Schema,
  title: z.string().min(1).max(120),
  currency: currencyCodeSchema,
  totalMinor: positiveMinorAmountSchema,
  payerId: uuidV4Schema,
  shares: z
    .array(z.object({ memberId: uuidV4Schema, amountMinor: nonNegativeMinorAmountSchema }))
    .min(1),
});

export type ExpenseRecord = z.infer<typeof expenseRecordSchema>;
