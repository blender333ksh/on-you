const NAMESPACE = 'triple:';
const REMEMBER_ME_KEY = `${NAMESPACE}remember-me`;
const LAST_TRIP_CODE_KEY = `${NAMESPACE}last-trip-code`;

export function setRememberMePreference(remember: boolean): void {
  try {
    window.localStorage.setItem(REMEMBER_ME_KEY, remember ? '1' : '0');
  } catch {
    // 스토리지 접근 불가 환경 무시
  }
}

export function getRememberMePreference(): boolean {
  try {
    const saved = window.localStorage.getItem(REMEMBER_ME_KEY);
    return saved !== '0';
  } catch {
    return true;
  }
}

export function setLastTripCode(tripCode: string): void {
  try {
    const normalized = tripCode.trim().toUpperCase();
    if (normalized) {
      window.localStorage.setItem(LAST_TRIP_CODE_KEY, normalized);
    }
  } catch {
    // 무시
  }
}

export function getLastTripCode(): string {
  try {
    return window.localStorage.getItem(LAST_TRIP_CODE_KEY) || '';
  } catch {
    return '';
  }
}

export const authStorageAdapter = {
  getItem(key: string): string | null {
    try {
      const fromLocal = window.localStorage.getItem(key);
      if (fromLocal !== null) {
        return fromLocal;
      }
      return window.sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },

  setItem(key: string, value: string): void {
    try {
      if (getRememberMePreference()) {
        window.localStorage.setItem(key, value);
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
        window.localStorage.removeItem(key);
      }
    } catch {
      // 스토리지 용량 초과 등 예외 무시
    }
  },

  removeItem(key: string): void {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // 무시
    }
  }
};
