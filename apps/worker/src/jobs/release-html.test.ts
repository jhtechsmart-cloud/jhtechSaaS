import { describe, expect, it } from "vitest";
import { ReleaseOrderDetailsSchema } from "@jhtechsaas/shared";
import { renderReleaseHtml, type ReleaseHtmlData } from "./release-html";

// 출고의뢰서 HTML 조립 — 섹션·선택값·장비구분 분기·이스케이프·폰트 임베드.
function make(over: Partial<ReleaseHtmlData> = {}): ReleaseHtmlData {
  return {
    seqNo: "REL-20260617-00042",
    version: 1,
    company: "애드넷",
    deviceName: "JU-9060",
    contactPhone: "010-1234-5678",
    installAddress: "서울 금천구 1",
    installAtLabel: "2026-07-01 13:30",
    assigneeName: "박영업",
    issuedDateLabel: "2026년 6월 17일",
    deviceKind: "printer",
    details: ReleaseOrderDetailsSchema.parse({
      printer: { rip: "토파즈", colors: ["CMYK", "화이트(W)"], headType: "리코 G5i" },
      prep: { transport: ["윙바디"], electrical: ["케이블"] },
      site: { power: "단상 220V", blower: { install: true, note: "기본장착" } },
    }),
    fontDataUri: "data:font/otf;base64,AAAA",
    ...over,
  };
}

describe("renderReleaseHtml", () => {
  it("헤더·고객정보값 + 영업담당자 포함", () => {
    const html = renderReleaseHtml(make());
    expect(html).toContain("장비출고의뢰서");
    expect(html).toContain("REL-20260617-00042");
    expect(html).toContain("애드넷");
    expect(html).toContain("JU-9060");
    expect(html).toContain("2026-07-01 13:30");
    // 영업담당자 — 고객정보 제목 우측
    expect(html).toMatch(/영업담당자[\s\S]*박영업/);
  });

  it("영업담당자 미지정 시 '미배정' 표기", () => {
    const html = renderReleaseHtml(make({ assigneeName: "" }));
    expect(html).toMatch(/영업담당자[\s\S]*미배정/);
  });

  it("선택 장비만 상세 표 + 미선택 장비는 소제목으로만 표시", () => {
    const html = renderReleaseHtml(make({ deviceKind: "printer" }));
    expect(html).toContain("프린터 · 선택됨");
    expect(html).toContain("커팅기 · 미선택"); // 미선택은 소제목만
    expect(html).toContain("토파즈");
    expect(html).toContain("CMYK");
    expect(html).toContain("화이트(W)");
    // 고정 옵션은 미선택도 칩으로 노출(체크박스 양식)
    expect(html).toContain("바니쉬");
    // 추가 옵션 '기타'(RIP)·'프라이머'(칼라)도 칩으로 노출
    expect(html).toContain("기타");
    expect(html).toContain("프라이머");
  });

  it("민트 자동채움 흔적 제거 — 안내문·자동/설문 배지 없음", () => {
    const html = renderReleaseHtml(make());
    expect(html).not.toContain("자동으로 채워진");
    expect(html).not.toContain("설문 연동");
  });

  it("RIP '기타' 선택 시 직접입력값 출력, 칼라 직접입력값 출력", () => {
    const html = renderReleaseHtml(
      make({
        deviceKind: "printer",
        details: ReleaseOrderDetailsSchema.parse({
          printer: { rip: "기타", ripOther: "커스텀RIP X", colors: ["프라이머"], colorsOther: "스팟 화이트" },
        }),
      }),
    );
    expect(html).toContain("커스텀RIP X"); // 제공 RIP(기타) 직접입력
    expect(html).toContain("스팟 화이트"); // 칼라 직접입력
  });

  it("RIP가 '기타'가 아니면 ripOther는 출력 안 함", () => {
    const html = renderReleaseHtml(
      make({
        deviceKind: "printer",
        details: ReleaseOrderDetailsSchema.parse({ printer: { rip: "토파즈", ripOther: "안나옴값" } }),
      }),
    );
    expect(html).not.toContain("안나옴값");
  });

  it("커팅기 선택 시 커팅기 상세 표 + 선택 툴 체크", () => {
    const html = renderReleaseHtml(
      make({
        deviceKind: "cutter",
        details: ReleaseOrderDetailsSchema.parse({ cutter: { tools: ["기본툴", "RCT(로터리)"], camera: ["내장형"] } }),
      }),
    );
    expect(html).toContain("커팅기 · 선택됨");
    expect(html).toContain("프린터 · 미선택");
    expect(html).toContain("기본툴");
    expect(html).toContain("RCT(로터리)");
    expect(html).toContain("내장형");
  });

  it("준비사항·현장정보 체크박스·설치 토글 렌더", () => {
    const html = renderReleaseHtml(make());
    expect(html).toContain("윙바디");
    expect(html).toContain("단상 220V");
    expect(html).toContain("기본장착"); // 링블로워 note
    // 선택 항목은 chk on(✓)으로 렌더
    expect(html).toMatch(/chk on[\s\S]*윙바디/);
  });

  // 2026-11-19 미팅 반영: 링블로워 설치 칸 제거·건조기 설치 추가·전기/기타 준비물 직접 추가 항목.
  it("새 문서: 링블로워 설치 칸 없음, 건조기 설치 칸 있음", () => {
    const html = renderReleaseHtml(
      make({ details: ReleaseOrderDetailsSchema.parse({ site: { dryer: { install: true, note: "에어드라이어 1대" } } }) }),
    );
    expect(html).not.toContain("<th>링블로워</th>");
    expect(html).toContain("<th>건조기</th>");
    expect(html).toContain("에어드라이어 1대");
  });

  it("옛 문서: 링블로워 설치가 체크돼 있으면 그대로 보여준다", () => {
    const html = renderReleaseHtml(make()); // 기본 make()는 blower 설치·'기본장착'
    expect(html).toContain("<th>링블로워</th>");
  });

  it("전기 관련·기타 준비물의 직접 추가 항목과 옛 고정 항목은 체크된 칩으로 출력", () => {
    const html = renderReleaseHtml(
      make({
        details: ReleaseOrderDetailsSchema.parse({
          prep: { electrical: ["케이블", "발전기 대여"], otherPrep: ["에어라인(8mm)", "소화기"] },
        }),
      }),
    );
    expect(html).toMatch(/chk on"><span class="box">✓<\/span>발전기 대여/);
    expect(html).toMatch(/chk on"><span class="box">✓<\/span>소화기/);
    expect(html).toMatch(/chk on"><span class="box">✓<\/span>에어라인\(8mm\)/); // 옛 문서 보존
  });

  it("에어라인(8mm)은 새 문서에서 고정 칩으로 나오지 않는다", () => {
    const html = renderReleaseHtml(make());
    expect(html).not.toContain("에어라인(8mm)");
  });

  it("준비사항 박스별 특이사항 — 값 있을 때만 체크칩 아래 출력", () => {
    const withNotes = renderReleaseHtml(
      make({
        details: ReleaseOrderDetailsSchema.parse({
          prep: {
            transport: ["카고"],
            transportNote: "지게차 필요",
            electricalNote: "380V 분전반 확인",
            inboundNote: "계단 이동 인력 2명",
            otherPrepNote: "로고 파일 미수령",
          },
        }),
      }),
    );
    expect(withNotes).toContain("지게차 필요");
    expect(withNotes).toContain("380V 분전반 확인");
    expect(withNotes).toContain("계단 이동 인력 2명");
    expect(withNotes).toContain("로고 파일 미수령");
    expect(withNotes).toContain('<div class="prepnote">'); // 특이사항 줄
    // 특이사항이 없으면 prepnote 줄 자체가 없다(기존 PDF와 동일 — 1장 여백 보존)
    expect(renderReleaseHtml(make())).not.toContain('<div class="prepnote">');
  });

  it("준비사항 특이사항도 이스케이프", () => {
    const html = renderReleaseHtml(
      make({
        details: ReleaseOrderDetailsSchema.parse({ prep: { transportNote: '<img src=x onerror="1">' } }),
      }),
    );
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
  });

  it("메모/특이사항 — 항상 섹션 표시(빈 칸 유지), 있으면 내용·줄바꿈→br 렌더", () => {
    const withMemo = renderReleaseHtml(
      make({ details: ReleaseOrderDetailsSchema.parse({ memo: "분해 입고 필요\n사다리차 예약" }) }),
    );
    expect(withMemo).toContain("메모 / 특이사항");
    expect(withMemo).toContain("분해 입고 필요");
    expect(withMemo).toContain("<br>"); // 줄바꿈 보존
    // 메모 없어도 섹션(작성 공간)은 항상 표시
    expect(renderReleaseHtml(make())).toContain("메모 / 특이사항");
  });

  it("폰트 data-URI를 @font-face에 임베드", () => {
    const html = renderReleaseHtml(make({ fontDataUri: "data:font/otf;base64,ZZZ" }));
    expect(html).toContain("@font-face");
    expect(html).toContain("data:font/otf;base64,ZZZ");
  });

  it("HTML 특수문자 이스케이프(인젝션 방지)", () => {
    const html = renderReleaseHtml(make({ company: "<script>x</script>" }));
    expect(html).not.toContain("<script>x</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
