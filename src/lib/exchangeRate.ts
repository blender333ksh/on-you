export interface LatestKrwRates {
  TWD: number;
  USD: number;
  updatedAtLabel: string;
}

interface OpenErApiResponse {
  result?: string;
  time_last_update_unix?: number;
  rates?: Record<string, number>;
}

const EXCHANGE_RATE_ENDPOINT = 'https://open.er-api.com/v6/latest/KRW';
const FETCH_TIMEOUT_MS = 8000;

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function fetchLatestKrwRates(): Promise<LatestKrwRates> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(EXCHANGE_RATE_ENDPOINT, {
      method: 'GET',
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`환율 서버 응답 오류 (${response.status})`);
    }

    const data = (await response.json()) as OpenErApiResponse;
    const twdPerKrw = data.rates?.TWD;
    const usdPerKrw = data.rates?.USD;

    if (
      data.result !== 'success' ||
      typeof twdPerKrw !== 'number' ||
      typeof usdPerKrw !== 'number' ||
      !Number.isFinite(twdPerKrw) ||
      !Number.isFinite(usdPerKrw) ||
      twdPerKrw <= 0 ||
      usdPerKrw <= 0
    ) {
      throw new Error('환율 데이터 형식이 올바르지 않습니다.');
    }

    const convertedTwd = roundToTwoDecimals(1 / twdPerKrw);
    const convertedUsd = roundToTwoDecimals(1 / usdPerKrw);

    if (
      !Number.isFinite(convertedTwd) ||
      !Number.isFinite(convertedUsd) ||
      convertedTwd <= 0 ||
      convertedUsd <= 0
    ) {
      throw new Error('환율 계산 결과가 올바르지 않습니다.');
    }

    const updatedDate = data.time_last_update_unix
      ? new Date(data.time_last_update_unix * 1000)
      : new Date();

    const updatedAtLabel = new Intl.DateTimeFormat('ko-KR', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(updatedDate);

    return {
      TWD: convertedTwd,
      USD: convertedUsd,
      updatedAtLabel
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('환율 조회 시간이 초과되었습니다. 직접 입력해 주세요.', { cause: err });
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error('최신 환율을 불러오지 못했습니다. 직접 입력해 주세요.', { cause: err });
  } finally {
    window.clearTimeout(timer);
  }
}
