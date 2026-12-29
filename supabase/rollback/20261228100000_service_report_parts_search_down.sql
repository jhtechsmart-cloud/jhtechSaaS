-- 서비스 리포트 부품 이름 검색 함수 제거(롤백). 앱의 증상 검색은 이 함수를 or()에서 참조하므로 앱 롤백과 함께 적용.
drop function if exists public.service_report_parts_text(public.service_reports);
