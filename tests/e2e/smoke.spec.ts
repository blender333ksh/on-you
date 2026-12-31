import { expect, test } from "@playwright/test";
import { TEST_IDS } from "../../shared/testIds";

test.describe("triple 모바일(390px) E2E 스모크 테스트", () => {
  test("초기 로드, 모바일 폭(390px) 깨짐 없음, 콘솔/5xx 에러 없음", async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.goto("./", { waitUntil: "networkidle" });
    await expect(
      page.locator("h1, h2, [role='heading'], button, input").first()
    ).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test("여행 진입/생성 → 영수증 등록 → 정산 결과 확인 → 새로고침 유지", async ({ page }) => {
    test.skip(
      !process.env.E2E_RUN_FULL_FLOW,
      "E2E_RUN_FULL_FLOW=1 및 UI data-testid 연결 후 실행합니다."
    );

    const consoleErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.goto("./", { waitUntil: "networkidle" });

    const createBtn = page.getByTestId(TEST_IDS.createTripButton);
    if (await createBtn.isVisible().catch(() => false)) {
      await createBtn.click();
    } else {
      await page.getByTestId(TEST_IDS.tripCodeInput).fill(process.env.E2E_TRIP_CODE || "KAO27");
      await page.getByTestId(TEST_IDS.tripSubmitButton).click();
    }

    const uniqueTitle = `E2E-Coffee-${Date.now()}`;
    await page.getByTestId(TEST_IDS.expenseTitleInput).fill(uniqueTitle);
    await page.getByTestId(TEST_IDS.expenseAmountInput).fill("10000");
    await page.getByTestId(TEST_IDS.expenseSubmitButton).click();

    await expect(page.getByTestId(TEST_IDS.settlementResultList)).toBeVisible();

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText(uniqueTitle)).toBeVisible();
    await expect(page.getByTestId(TEST_IDS.settlementResultList)).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
