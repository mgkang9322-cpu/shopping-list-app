const { chromium } = require('playwright');
const path = require('path');

const FILE_URL = 'file:///' + path.resolve(__dirname, 'shopping-list.html').replace(/\\/g, '/');

async function runTests() {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  let passed = 0;
  let failed = 0;

  function ok(name) {
    console.log(`  ✅ PASS: ${name}`);
    passed++;
  }
  function fail(name, reason) {
    console.log(`  ❌ FAIL: ${name} — ${reason}`);
    failed++;
  }

  async function assert(name, fn) {
    try {
      await fn();
      ok(name);
    } catch (e) {
      fail(name, e.message);
    }
  }

  console.log('\n🛒 쇼핑 리스트 앱 자동 테스트\n');
  await page.goto(FILE_URL);

  // localStorage 초기화
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  // ─── 1. 아이템 추가 ───────────────────────────────────────────
  console.log('📋 [1] 아이템 추가 테스트');

  await assert('빈 입력 시 추가 안 됨', async () => {
    const before = await page.locator('li').count();
    await page.click('button:has-text("+")');
    const after = await page.locator('li').count();
    if (after !== before) throw new Error(`빈값 추가됨 (before=${before}, after=${after})`);
  });

  await assert('사과 추가', async () => {
    await page.fill('#itemInput', '사과');
    await page.click('button:has-text("+")');
    await page.waitForSelector('.item-text');
    const texts = await page.locator('.item-text').allTextContents();
    if (!texts.includes('사과')) throw new Error('사과가 목록에 없음');
  });

  await assert('바나나 추가 (Enter 키)', async () => {
    await page.fill('#itemInput', '바나나');
    await page.press('#itemInput', 'Enter');
    const texts = await page.locator('.item-text').allTextContents();
    if (!texts.includes('바나나')) throw new Error('바나나가 목록에 없음');
  });

  await assert('우유 추가', async () => {
    await page.fill('#itemInput', '우유');
    await page.click('button:has-text("+")');
    const count = await page.locator('.item-text').count();
    if (count !== 3) throw new Error(`아이템 수 불일치 (expected 3, got ${count})`);
  });

  await assert('추가 후 입력창 비워짐', async () => {
    const val = await page.inputValue('#itemInput');
    if (val !== '') throw new Error(`입력창에 값이 남아있음: "${val}"`);
  });

  await assert('요약 정보 표시', async () => {
    const summary = await page.locator('#summary').textContent();
    if (!summary.includes('3')) throw new Error(`요약에 3이 없음: "${summary}"`);
  });

  // ─── 2. 체크 기능 ─────────────────────────────────────────────
  console.log('\n✅ [2] 체크(완료) 기능 테스트');

  await assert('첫 번째 아이템 체크', async () => {
    await page.locator('.check-btn').first().click();
    const isDone = await page.locator('li').first().evaluate(el => el.classList.contains('done'));
    if (!isDone) throw new Error('done 클래스가 추가되지 않음');
  });

  await assert('체크된 아이템 취소선 적용', async () => {
    const style = await page.locator('li.done .item-text').evaluate(el =>
      window.getComputedStyle(el).textDecoration
    );
    if (!style.includes('line-through')) throw new Error(`취소선 없음: ${style}`);
  });

  await assert('요약 완료 수 업데이트 (1개)', async () => {
    const summary = await page.locator('#summary').textContent();
    if (!summary.includes('완료') || !summary.includes('1')) throw new Error(`요약 오류: "${summary}"`);
  });

  await assert('체크 토글 (완료 → 미완료)', async () => {
    await page.locator('.check-btn').first().click();
    const isDone = await page.locator('li').first().evaluate(el => el.classList.contains('done'));
    if (isDone) throw new Error('토글 후에도 done 클래스가 남아있음');
  });

  // ─── 3. 아이템 삭제 ───────────────────────────────────────────
  console.log('\n🗑️ [3] 아이템 삭제 테스트');

  // 사과 다시 체크 (완료 항목 삭제 테스트용)
  await page.locator('.check-btn').first().click();

  await assert('삭제 버튼으로 아이템 제거', async () => {
    const before = await page.locator('.item-text').count();
    await page.locator('.del-btn').last().click();
    const after = await page.locator('.item-text').count();
    if (after !== before - 1) throw new Error(`삭제 후 count 불일치 (before=${before}, after=${after})`);
  });

  await assert('삭제 후 요약 업데이트', async () => {
    const summary = await page.locator('#summary').textContent();
    if (!summary.includes('2')) throw new Error(`삭제 후 요약에 2가 없음: "${summary}"`);
  });

  // ─── 4. 완료 항목 일괄 삭제 ──────────────────────────────────
  console.log('\n🧹 [4] 완료 항목 일괄 삭제 테스트');

  await assert('"완료 항목 모두 삭제" 버튼 작동', async () => {
    await page.click('.clear-btn');
    const doneCount = await page.locator('li.done').count();
    if (doneCount !== 0) throw new Error(`완료 항목이 남아있음: ${doneCount}개`);
  });

  await assert('미완료 아이템 유지됨', async () => {
    const remaining = await page.locator('.item-text').count();
    if (remaining < 1) throw new Error('미완료 아이템도 삭제됨');
  });

  // ─── 5. localStorage 영속성 ──────────────────────────────────
  console.log('\n💾 [5] localStorage 영속성 테스트');

  await assert('새로고침 후 데이터 유지', async () => {
    const before = await page.locator('.item-text').allTextContents();
    await page.reload();
    const after = await page.locator('.item-text').allTextContents();
    if (JSON.stringify(before) !== JSON.stringify(after))
      throw new Error(`새로고침 후 데이터 불일치\nbefore: ${before}\nafter: ${after}`);
  });

  // ─── 결과 ──────────────────────────────────────────────────────
  console.log(`\n${'─'.repeat(40)}`);
  console.log(`결과: ${passed + failed}개 테스트 중 ✅ ${passed}개 통과 / ❌ ${failed}개 실패`);
  console.log('─'.repeat(40));

  await browser.close();
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(e => {
  console.error('테스트 실행 오류:', e);
  process.exit(1);
});