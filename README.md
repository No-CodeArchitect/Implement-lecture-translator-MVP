# Lecture Flow — 실시간 강의 통역 MVP

영어 강의 음성을 운영자 브라우저에서 OpenAI `gpt-realtime-translate`로 한 번만 처리하고, 한국어 자막을 Supabase Realtime로 최대 50개 교육생 연결에 방송하는 Next.js 앱입니다. 교육생에게 번역 음성을 재생하지 않으며 음성 바이트를 DB, 파일, 로그에 저장하지 않습니다.

## 구현 범위

- Supabase 이메일/비밀번호 운영자 로그인
- 강의 생성, 공개 참가 링크와 QR 코드
- 마이크 권한·장치·입력 레벨 사전 점검
- OpenAI Realtime Translation WebRTC 연결
- 영어 원문/한국어 번역 partial 및 final 자막
- DB RPC 기반 원자적 순번, 멱등 저장, Realtime Broadcast
- 시작·일시정지·재개·종료와 자동 재연결
- 익명 교육생 입장, 50개 연결 제한, heartbeat 집계
- 누락 자막 REST 재동기화, 중복 제거
- 교육생 원문 토글, 4단계 글자 크기, 자동 스크롤
- 종료 후 Responses API 구조화 요약과 재시도
- 운영자 기록 조회와 cascade 삭제
- RLS, 소유권 검사, DB 기반 공개 API rate limit, 보존/고아 세션 정리 함수

명세에서 제외한 채팅, 질문, 출석, 음성 재생/녹음, 다국어, 자료 업로드, 결제, 네이티브 앱은 구현하지 않았습니다.

## 구조

```text
운영자 마이크 ─WebRTC─> OpenAI Realtime Translation
                         │ transcript delta
                         ▼
                브라우저 OpenAI 어댑터
                         │ partial / final
                         ▼
Next.js 소유권 API ─> Supabase RPC 저장 ─> Supabase Broadcast ─> 교육생 최대 50명
                         │
                         └─> 종료 후 OpenAI Responses 요약
```

OpenAI 공식 Translation 가이드에 맞춰 서버가 `/v1/realtime/translations/client_secrets`에서 단기 키를 만들고, 브라우저가 SDP를 `/v1/realtime/translations/calls`로 전송합니다. UI는 문서화된 `session.input_transcript.delta`, `session.output_transcript.delta`만 어댑터에서 해석합니다. 공급자에 문서화되지 않은 완료 이벤트를 추측하지 않고 번역 델타가 1.1초 동안 멈춘 시점을 내부 세그먼트 경계로 사용합니다.

## 필수 환경변수

`.env.example`을 `.env.local`로 복사해 값을 입력합니다.

| 변수                                | 용도                                            | 노출 범위     |
| ----------------------------------- | ----------------------------------------------- | ------------- |
| `OPENAI_API_KEY`                    | Translation 단기 키 및 요약 호출                | 서버 전용     |
| `OPENAI_REALTIME_TRANSLATION_MODEL` | 기본 `gpt-realtime-translate`                   | 서버 전용     |
| `OPENAI_SUMMARY_MODEL`              | Responses 요약 모델. 기본 예시는 `gpt-5.6-luna` | 서버 전용     |
| `NEXT_PUBLIC_SUPABASE_URL`          | Supabase 프로젝트 URL                           | 브라우저 허용 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`     | Supabase anon/publishable 키                    | 브라우저 허용 |
| `SUPABASE_SERVICE_ROLE_KEY`         | 서버 DB 쓰기와 방송                             | 서버 전용     |
| `PUBLIC_APP_URL`                    | QR/참가 링크 기준 URL                           | 서버          |
| `SESSION_CAPACITY`                  | 최대 연결 수. MVP 상한 50                       | 서버          |
| `SESSION_MAX_MINUTES`               | 강의 시간 상한                                  | 서버          |
| `SUMMARY_MAX_RETRIES`               | 요약 자동 재시도, 최대 5                        | 서버          |
| `CAPTION_RETENTION_DAYS`            | 보존 정리 함수 기본 운영값                      | 서버          |
| `NEXT_PUBLIC_APP_VERSION`           | 세션에 기록할 앱 버전                           | 브라우저 허용 |

`OPENAI_API_KEY`와 `SUPABASE_SERVICE_ROLE_KEY`에는 절대 `NEXT_PUBLIC_` 접두사를 붙이지 마세요.

## Supabase 준비

1. Supabase 프로젝트를 만들고 Auth에서 Email provider를 활성화합니다.
2. Dashboard의 Authentication → Users에서 MVP 운영자 계정을 만듭니다. 앱은 공개 회원가입 화면을 제공하지 않습니다.
3. Auth에서 Anonymous Sign-Ins를 활성화합니다. 참여자는 개인정보 없는 임시 인증을 사용하며 운영자 권한은 얻지 못합니다.
4. Supabase CLI를 연결하고 마이그레이션을 적용합니다.

```powershell
supabase login
supabase link --project-ref <project-ref>
supabase db push
```

또는 [`supabase/migrations/202608030001_initial_mvp.sql`](./supabase/migrations/202608030001_initial_mvp.sql)을 SQL Editor에서 한 번 실행합니다. 테이블·enum·index·RLS·RPC가 함께 생성됩니다. 교육생은 DB를 직접 읽거나 쓰지 않고 공개 토큰을 검증하는 Next.js API만 사용합니다.

Realtime Broadcast는 확정 자막의 DB 저장이 성공한 뒤 서버 service role로 발행합니다. 채널 이름에는 192비트 무작위 `session.public_ref`를 사용합니다. 참여자 채널은 private이며 `realtime.messages`의 RLS가 Broadcast 수신만 허용합니다. INSERT 정책은 만들지 않으므로 참여자 클라이언트는 이벤트를 발행할 수 없습니다. Realtime Settings에서는 **Allow public access를 끄고 private-only 채널을 강제**하세요.

50명이 같은 공인 IP에서 동시에 처음 입장할 수 있도록 Auth의 anonymous sign-in rate limit을 최소 60회/시간으로 조정하세요. 운영 환경에서는 CAPTCHA/Turnstile도 함께 설정하는 것이 좋습니다. 부하 테스트는 인증 제한을 소모하지 않도록 하나의 임시 세션을 50개 Realtime 연결에 재사용합니다.

## 로컬 실행

Node.js 22 이상을 권장합니다.

```powershell
npm.cmd install
Copy-Item .env.example .env.local
# .env.local 값을 입력
npm.cmd run dev
```

브라우저에서 `http://localhost:3000/admin/login`을 열어 다음 순서로 확인합니다.

1. 운영자 로그인 → 새 강의 생성
2. 대기실에서 마이크 권한 허용 및 입력 레벨 확인
3. 별도 모바일/시크릿 창으로 QR 참가 링크 열기
4. 통역 시작 → 영어 발화 → 두 화면의 한국어 자막 확인
5. 일시정지/재개 → 종료
6. 기록 화면에서 원문·번역과 요약 상태 확인

마이크와 WebRTC는 배포 환경에서 HTTPS가 필요합니다. `localhost`는 브라우저의 secure-context 예외로 동작합니다.

## 검증 명령

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium webkit
npm.cmd run test:e2e
npm.cmd audit --audit-level=high
```

50개 연결·60분 soak 테스트는 실행 중인 실제 강의를 대상으로 수행합니다.

```powershell
$env:SOAK_BASE_URL='https://your-app.example.com'
$env:SOAK_PUBLIC_TOKEN='<join URL의 공개 토큰>'
$env:NEXT_PUBLIC_SUPABASE_URL='https://<ref>.supabase.co'
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY='<anon key>'
$env:SOAK_PARTICIPANTS='50'
$env:SOAK_DURATION_MINUTES='60'
npm.cmd run test:soak
```

스크립트는 연결 성공 수, 채널 오류, 확정 자막 중복·순서 누락, heartbeat 오류를 집계하고 이상이 있으면 실패 종료합니다. 테스트 중 운영자 쪽에서 비식별 영어 음성 fixture를 재생해야 자막 순서 지표도 측정됩니다.

## 지연 측정

공급자 Translation delta에는 명세의 `source_audio_end_at`과 정확히 같은 시각이 제공되지 않으므로, 마지막 영어 원문 delta 수신 시각을 발화 종료 근사값으로 사용합니다. 운영자 화면의 “추정 자막 지연”과 `lecture_sessions.estimated_latency_ms`는 그 시각부터 확정 저장까지를 측정합니다. 실제 배포 수용 시험에서는 최소 30개 발화의 평균과 P95를 별도로 기록해 평균 2~4초, P95 6초 목표를 확인해야 합니다.

## 운영과 장애 대응

- OpenAI 429/5xx: UI가 오류와 재시도를 표시합니다. 계정의 Realtime audio-minute 한도도 확인하세요.
- WebRTC 단절: 최대 3회 지수 지연 재연결 후 `ERROR`로 전환합니다. 교육생은 마지막 자막을 유지하며 REST로 누락분을 복원합니다.
- 비정상 운영자 종료: 1분 간격 스케줄러에서 `select public.cleanup_orphan_sessions(5);`를 실행하세요.
- 보존 정책: 매일 `select public.cleanup_expired_lecture_data(90);`를 실행하세요. 실제 일수는 조직 정책에 맞춰 변경합니다.
- 요약 실패: 운영자 기록 화면에서 수동 재시도합니다. `after()` 작업은 Vercel 함수 실행 한도 안에서 동작하며, 대규모 운영 전에는 Supabase Queue/Edge Function 같은 내구성 queue로 교체하는 것을 권장합니다.
- 비용 보호: room별 활성 세션 unique index, 90분 기본 상한, summary 단일 row와 재시도 상한이 적용됩니다.

DB 변경 롤백은 새 역마이그레이션으로 수행합니다. 이미 자막 데이터가 있는 운영 환경에서 초기 마이그레이션을 직접 되돌리거나 테이블을 삭제하지 마세요.

## 현재 검증 범위

로컬에서 strict TypeScript, ESLint, 12개 단위 테스트, Next.js 프로덕션 빌드, Chromium/WebKit 320px E2E, private Realtime 전송 회귀 검사, high 이상 의존성 감사를 통과했습니다. 실제 OpenAI/Supabase 키가 제공되지 않은 상태에서는 실 API 음성 품질, 실제 평균/P95 지연, 50명·60분 soak, RLS 통합 시험을 실행할 수 없으므로 위 절차로 배포 대상 프로젝트에서 최종 확인해야 합니다.

공식 참고: [OpenAI Realtime translation](https://developers.openai.com/api/docs/guides/realtime-translation), [GPT-Realtime-Translate 모델](https://developers.openai.com/api/docs/models/gpt-realtime-translate)
