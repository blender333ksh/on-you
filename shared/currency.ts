export const SUPPORTED_CURRENCIES = ["KRW", "TWD", "JPY", "USD", "EUR"] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export interface CurrencyMeta {
  readonly code: CurrencyCode;
  readonly decimals: 0 | 2;
  readonly symbol: string;
}

export const CURRENCY_META: Record<CurrencyCode, CurrencyMeta> = {
  KRW: { code: "KRW", decimals: 0, symbol: "₩" },
  TWD: { code: "TWD", decimals: 0, symbol: "NT$" },
  JPY: { code: "JPY", decimals: 0, symbol: "¥" },
  USD: { code: "USD", decimals: 2, symbol: "$" },
  EUR: { code: "EUR", decimals: 2, symbol: "€" },
};

export class CurrencyFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CurrencyFormatError";
  }
}

export function parseDisplayAmountToMinor(
  rawInput: string,
  currency: CurrencyCode
): number {
  const trimmed = rawInput.trim().replace(/,/g, "");
  if (!trimmed) throw new CurrencyFormatError("금액을 입력해 주세요.");
  if (trimmed.startsWith("-")) throw new CurrencyFormatError("음수 금액은 입력할 수 없습니다.");

  const { decimals } = CURRENCY_META[currency];
  const pattern = decimals === 0 ? /^\d+$/ : /^\d+(?:\.\d{1,2})?$/;

  if (!pattern.test(trimmed)) {
    throw new CurrencyFormatError(
      decimals === 0
        ? `${currency}는 소수점 없는 정수만 입력할 수 있습니다.`
        : `${currency}는 소수점 둘째 자리까지만 입력할 수 있습니다.`
    );
  }

  const [wholePart, fracPart = ""] = trimmed.split(".");
  const normalizedDigits =
    decimals === 0 ? wholePart : wholePart + fracPart.padEnd(decimals, "0");

  const minorBigInt = BigInt(normalizedDigits);
  if (minorBigInt <= 0n) throw new CurrencyFormatError("금액은 0보다 커야 합니다.");
  if (minorBigInt > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new CurrencyFormatError("허용 가능한 최대 금액 범위를 초과했습니다.");
  }

  return Number(minorBigInt);
}

function addThousandsSeparator(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatMinorAmount(
  amountMinor: number,
  currency: CurrencyCode
): string {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new CurrencyFormatError("금액은 안전한 정수(minor unit)여야 합니다.");
  }

  const { decimals, symbol } = CURRENCY_META[currency];
  const isNegative = amountMinor < 0;
  const absDigits = String(Math.abs(amountMinor));

  let formattedNumber: string;
  if (decimals === 0) {
    formattedNumber = addThousandsSeparator(absDigits);
  } else {
    const padded = absDigits.padStart(decimals + 1, "0");
    const whole = padded.slice(0, -decimals);
    const frac = padded.slice(-decimals);
    formattedNumber = `${addThousandsSeparator(whole)}.${frac}`;
  }

  return `${isNegative ? "-" : ""}${symbol}${formattedNumber}`;
}
