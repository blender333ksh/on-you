import type { PlaceSearchResult } from '../types/models';

const GOOGLE_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

export const isGooglePlacesConfigured = Boolean(GOOGLE_API_KEY);

interface GooglePlaceApiItem {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  googleMapsUri?: string;
  photos?: Array<{ name?: string }>;
}

export async function searchGooglePlaces(query: string): Promise<PlaceSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  if (!GOOGLE_API_KEY) {
    throw new Error('Google Places API 키가 설정되지 않았습니다. 장소명을 직접 입력해 주세요.');
  }

  const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': GOOGLE_API_KEY,
      'X-Goog-FieldMask':
        'places.id,places.displayName,places.formattedAddress,places.googleMapsUri,places.photos'
    },
    body: JSON.stringify({
      textQuery: trimmed,
      languageCode: 'ko',
      maxResultCount: 6,
      locationBias: {
        circle: {
          // 가오슝 중심 좌표 기준 40km 우선 검색
          center: {
            latitude: 22.6273,
            longitude: 120.3014
          },
          radius: 40000
        }
      }
    })
  });

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error('오늘 구글 장소 검색 한도에 도달했습니다. 장소명을 직접 입력해 추가해 주세요.');
    }
    throw new Error(`장소 검색 중 오류가 발생했습니다. (HTTP ${response.status})`);
  }

  const data = (await response.json()) as { places?: GooglePlaceApiItem[] };
  const items = data.places || [];

  return items
    .filter((item) => Boolean(item.displayName?.text))
    .map((item) => ({
      placeId: item.id || '',
      name: item.displayName?.text || '',
      address: item.formattedAddress || '',
      googleMapsUrl:
        item.googleMapsUri || buildFallbackGoogleMapsUrl(item.displayName?.text || '', item.formattedAddress || ''),
      photoName: item.photos?.[0]?.name || null
    }));
}

export function getGooglePlacePhotoUrl(photoName: string | null): string | null {
  if (!photoName || !GOOGLE_API_KEY) {
    return null;
  }
  return `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=400&key=${encodeURIComponent(GOOGLE_API_KEY)}`;
}

export function buildFallbackGoogleMapsUrl(title: string, address?: string): string {
  const query = [title, address].filter(Boolean).join(' ').trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
