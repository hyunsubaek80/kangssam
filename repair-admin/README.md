# 강쌤철물 집수리 관리

전화·카카오톡 접수부터 기사 배정, 수리 처리, 완료 이력 조회까지 관리하는 직원용 웹앱입니다. 휴대폰과 PC 브라우저에서 사용할 수 있습니다.

## 화면

- 대시보드 및 접수 등록
- 수리의뢰 카드 목록과 기사 직접 배정
- 수리완료·수리취소·수리불가 탭과 고객 검색
- 의뢰 사진과 완료 사진 분리 표시, 1년 보증기간 표시
- 직원 로그인 및 관리자 직원 계정 등록·승인
- 관리자 가입자 삭제와 직원 권한 변경
- 직원 본인 이름·휴대폰번호 수정

## 온라인 연결 준비

이 앱은 Supabase Auth와 Postgres를 사용합니다. 공개 GitHub Pages에는 화면 코드만 올라가며 고객 자료는 Supabase에 저장됩니다. Supabase의 Row Level Security 정책은 승인된 직원만 수리 내역을 읽고 수정하도록 제한합니다. 직원 계정은 관리자 등록 방식이며 기본적으로 승인 대기 상태입니다.

1. Supabase에서 프로젝트를 만듭니다.
2. **SQL Editor**에서 `supabase-setup.sql` 전체를 실행합니다.
3. 현재 `backend-config.js`에는 Kangssam Repair Admin 프로젝트 URL과 publishable key가 설정되어 있습니다. 다른 프로젝트를 연결할 때만 값을 바꾸세요. `service_role` 키는 사용하지 않습니다.
4. Supabase **Authentication → URL Configuration**에서 **Site URL**을 `https://hyunsubaek80.github.io/kangssam/repair-admin/`로 설정하고, 같은 주소를 **Redirect URLs**에도 추가합니다. 가입 인증 링크는 현재 앱 주소로 돌아오도록 설정됩니다.
5. 최초 관리자는 Supabase Authentication에서 직접 생성한 계정으로 앱에 로그인한 뒤, 아래 SQL을 실행해 관리자 권한을 설정합니다.
6. Supabase SQL Editor에서 해당 계정을 최초 관리자로 승인합니다. 아래 SQL의 이메일을 실제 주소로 바꿔 실행합니다.

```sql
update public.repair_profiles
set approved = true, role = 'admin'
where id = (select id from auth.users where email = '관리자이메일');
```

7. 관리자는 **직원 등록** 메뉴에서 직원 이름, 휴대폰번호, 로그인 이메일, 초기 비밀번호를 입력해 계정을 만듭니다. 생성된 직원은 **직원 관리** 메뉴에서 권한을 정하고 승인해야 로그인할 수 있습니다. 가입자별 권한도 같은 화면에서 `admin`, `dispatcher`, `technician`으로 지정할 수 있습니다. 직원 관리와 내 정보 기능을 사용하려면 업데이트된 `supabase-setup.sql` 전체를 Supabase SQL Editor에서 다시 실행해 주세요. 스크립트는 이름·휴대폰번호 수정 권한과 관리자 승인·권한 변경·계정 삭제 RPC를 설정합니다. 삭제는 앱에서 관리자만 요청할 수 있고, 본인 계정과 다른 관리자 계정은 삭제되지 않습니다.
8. GitHub 저장소의 **Settings → Pages**에서 배포를 켜면 저장소 하위 경로 `/repair-admin/`로 접속할 수 있습니다.

## 관리자 직원 등록 함수 배포

GitHub Pages는 정적 호스팅이므로 Supabase `service_role` 키를 브라우저 코드에 넣지 않습니다. 직원 생성은 `admin-create-staff` Edge Function에서 수행합니다.

1. Supabase 프로젝트에 Edge Function `admin-create-staff`를 배포합니다. 저장소의 `repair-admin/supabase/functions/admin-create-staff/index.ts` 내용을 해당 함수의 `index.ts`로 사용합니다.
2. Supabase 프로젝트의 Edge Function 환경에는 `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`가 필요합니다. 기본 환경변수로 제공되지 않는 항목만 Dashboard의 Edge Functions → Secrets에서 설정하세요. service role 키를 GitHub나 브라우저 설정에 넣지 마세요.
3. 함수의 JWT 검증을 켜 둡니다. 함수는 요청 토큰과 직원 프로필을 확인해 승인된 관리자만 계정을 만들도록 다시 검사합니다.

## 데이터 보안과 백업

- 이메일 인증과 계정 승인을 마친 직원만 로그인할 수 있습니다.
- 고객 이름, 전화번호, 주소, 사진은 브라우저나 GitHub가 아니라 Supabase 데이터베이스에 저장됩니다.
- `backend-config.js`에는 브라우저 공개용 anon/publishable key만 넣습니다. `service_role` key나 비밀번호를 GitHub에 올리지 마세요.
- Supabase 프로젝트의 자동 백업, 보존 기간, 이메일 인증 설정을 실제 업무 시작 전에 확인하세요.
- Supabase 설정 전에는 로그인 및 업무 화면이 작동하지 않습니다.

