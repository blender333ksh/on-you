import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function loadEnvFile(fileName) {
  const fullPath = path.resolve(fileName);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`${fileName} 파일이 없습니다. .env.seed.example을 복사해 ${fileName}을 먼저 작성하세요.`);
  }
  const content = fs.readFileSync(fullPath, 'utf8');
  const result = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const sepIndex = line.indexOf('=');
    if (sepIndex === -1) {
      continue;
    }
    const key = line.slice(0, sepIndex).trim();
    const val = line.slice(sepIndex + 1).trim();
    result[key] = val;
  }
  return result;
}

function buildMemberEmail(tripCode, name) {
  const normalized = `${tripCode.trim().toLowerCase()}::${name.trim().toLowerCase()}`;
  const hash = crypto.createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 32);
  return `u_${hash}@on-you.local`;
}

async function main() {
  const env = loadEnvFile('.env.seed');
  const {
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    TRIP_CODE,
    TRIP_TITLE,
    START_DATE,
    END_DATE,
    SHARED_PASSWORD,
    MEMBER_NAMES
  } = env;

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !TRIP_CODE || !SHARED_PASSWORD || !MEMBER_NAMES) {
    throw new Error('.env.seed에 필수 값이 비어 있습니다.');
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });

  // 1. 여행 레코드 upsert
  const { data: existingTrip, error: findTripError } = await supabase
    .from('trips')
    .select('*')
    .eq('trip_code', TRIP_CODE.trim())
    .maybeSingle();

  if (findTripError) {
    throw findTripError;
  }

  let trip = existingTrip;
  if (!trip) {
    const { data: createdTrip, error: createTripError } = await supabase
      .from('trips')
      .insert({
        trip_code: TRIP_CODE.trim(),
        title: TRIP_TITLE || '가오슝 여행',
        start_date: START_DATE,
        end_date: END_DATE,
        default_rates: { KRW: 1, TWD: 44, USD: 1400 }
      })
      .select()
      .single();

    if (createTripError) {
      throw createTripError;
    }
    trip = createdTrip;
    console.log(`✅ 여행 생성 완료: ${trip.title} (${trip.trip_code})`);
  } else {
    console.log(`ℹ️ 기존 여행 사용: ${trip.title} (${trip.trip_code})`);
  }

  // 2. 기존 Auth 유저 목록 조회
  const { data: userListData, error: listUsersError } = await supabase.auth.admin.listUsers({
    perPage: 200
  });
  if (listUsersError) {
    throw listUsersError;
  }

  const names = MEMBER_NAMES.split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  for (let index = 0; index < names.length; index += 1) {
    const name = names[index];
    const email = buildMemberEmail(TRIP_CODE, name);

    let user = userListData.users.find((u) => u.email === email);

    if (!user) {
      const { data: createdUser, error: createUserError } = await supabase.auth.admin.createUser({
        email,
        password: SHARED_PASSWORD,
        email_confirm: true,
        user_metadata: {
          name,
          trip_code: TRIP_CODE.trim()
        }
      });

      if (createUserError) {
        throw createUserError;
      }
      user = createdUser.user;
      console.log(`✅ 계정 생성 완료: ${name}`);
    } else {
      const { error: updateUserError } = await supabase.auth.admin.updateUserById(user.id, {
        password: SHARED_PASSWORD
      });
      if (updateUserError) {
        throw updateUserError;
      }
      console.log(`ℹ️ 기존 계정 비밀번호 동기화 완료: ${name}`);
    }

    const { error: memberError } = await supabase.from('members').upsert(
      {
        id: user.id,
        trip_id: trip.id,
        name,
        sort_order: index,
        is_active: true
      },
      { onConflict: 'id' }
    );

    if (memberError) {
      throw memberError;
    }
    console.log(`✅ 멤버 연결 완료: ${name} (순서 ${index + 1})`);
  }

  console.log('\n🎉 모든 멤버 세팅이 완료되었습니다!');
  console.log(`로그인 테스트 정보 -> 여행 코드: ${TRIP_CODE} / 이름: ${names.join(', ')}`);
}

main().catch((err) => {
  console.error('❌ 세팅 실패:', err.message || err);
  process.exit(1);
});
