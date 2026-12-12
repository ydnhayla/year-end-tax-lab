/* 연말정산 미리계산소 — 자동 테스트 (의존성 없는 러너: python3 tests/run.py) */
'use strict';
var assert = require('assert');
var C = require('../assets/js/calc.js');
var pass = 0, fail = 0;

function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}
function eq(a, b, msg) {
  assert.strictEqual(a, b, (msg || '') + ' 기대값 ' + b + ' / 실제 ' + a);
}
function near(a, b, tol, msg) {
  assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' 기대값 ' + b + '±' + tol + ' / 실제 ' + a);
}

console.log('\n[1] 근로소득공제 (소득세법 §47)');
t('총급여 3,000만 → 975만', function () { eq(C.earnedIncomeDeduction(30000000), 9750000); });
t('총급여 5,000만 → 1,225만', function () { eq(C.earnedIncomeDeduction(50000000), 12250000); });
t('총급여 8,000만 → 1,375만', function () { eq(C.earnedIncomeDeduction(80000000), 13750000); });
t('총급여 1억 → 1,475만', function () { eq(C.earnedIncomeDeduction(100000000), 14750000); });
t('총급여 4억 → 2,000만 한도', function () { eq(C.earnedIncomeDeduction(400000000), 20000000); });
t('총급여 300만 → 70% = 210만', function () { eq(C.earnedIncomeDeduction(3000000), 2100000); });
t('총급여 5,000만 근로소득금액 3,775만', function () { eq(C.earnedIncome(50000000), 37750000); });

console.log('\n[2] 인적공제');
var pd = C.personalDeduction({ dependents: 3, seniors: 1, disabled: 1 });
t('3명 기본 450만 + 경로 100만 + 장애 200만', function () { eq(pd.total, 7500000); });
t('한부모 100만 추가', function () {
  eq(C.personalDeduction({ dependents: 2, familyType: 'single' }).total, 4000000);
});
t('부녀자 50만 추가', function () {
  eq(C.personalDeduction({ dependents: 2, familyType: 'female' }).total, 3500000);
});
t('부양가족 0명이면 본인 1명으로 보정', function () {
  eq(C.personalDeduction({ dependents: 0 }).total, 1500000);
});

console.log('\n[3] 4대보험료 추정 (2026년 요율)');
var ins = C.insuranceEstimate(50000000);
t('국민연금 4.75% = 237.5만', function () { eq(ins.pension, 2375000); });
t('건강보험 3.595% = 179.75만', function () { eq(ins.health, 1797500); });
t('장기요양 = 건강보험료 × 13.14%', function () { eq(ins.ltci, 236191); });
t('고용보험 0.9% = 45만', function () { eq(ins.employment, 450000); });
t('합계 4,858,691원', function () { eq(ins.total, 4858691); });
t('국민연금 기준소득월액 상한 659만 적용', function () {
  eq(C.insuranceEstimate(80000000).pension, 3756300);
});

console.log('\n[4] 신용카드 등 소득공제');
var card1 = C.cardDeduction({ gross: 50000000, credit: 10000000, debit: 4000000, market: 1000000, transit: 500000, culture: 0, children: 0 });
t('총급여 25% 문턱 = 1,250만', function () { eq(card1.threshold, 12500000); });
t('사용액 1,550만 → 초과 300만', function () { eq(card1.excess, 3000000); });
t('신용카드 15% → 45만', function () { eq(card1.baseCredit, 450000); });
t('추가한도 사용액 0 → 추가공제 0', function () { eq(card1.extraApplied, 0); });
t('공제액 45만', function () { eq(card1.deduction, 450000); });

var card2 = C.cardDeduction({ gross: 50000000, credit: 2000000, debit: 1000000, market: 10000000, transit: 4000000, culture: 0, children: 0 });
t('차감 순서: 신용 → 체크 → 전통시장', function () {
  eq(card2.consumed.credit, 2000000);
  eq(card2.consumed.debit, 1000000);
  eq(card2.consumed.market, 1500000);
});
t('기본 30만 + 추가 60만 = 90만', function () {
  eq(card2.baseCredit, 600000);
  eq(card2.extraCredit, 600000);
  eq(card2.deduction, 1200000);
});
t('전통시장 추가한도 300만 상한', function () {
  var r = C.cardDeduction({ gross: 50000000, credit: 0, debit: 0, market: 20000000, transit: 10000000, culture: 0, children: 0 });
  eq(r.extraCredit, 7000000);
  eq(r.extraApplied, 3000000);
  eq(r.deduction, 3000000);
});
t('자녀 2명 → 기본한도 400만', function () {
  var r = C.cardDeduction({ gross: 50000000, credit: 30000000, debit: 20000000, market: 0, transit: 0, culture: 0, children: 2 });
  eq(r.baseCredit, 6750000);
  eq(r.baseApplied, 4000000);
});
t('총급여 7,000만 초과 → 기본 250만·추가 200만', function () {
  var lim = C.cardLimit(80000000, 0);
  eq(lim.base, 2500000);
  eq(lim.extra, 2000000);
});
t('총급여 7,000만 초과 자녀 2명 → 기본 300만', function () {
  eq(C.cardLimit(80000000, 2).base, 3000000);
});
t('문턱 미달이면 공제 0·남은 금액 표시', function () {
  var r = C.cardDeduction({ gross: 40000000, credit: 5000000, debit: 2000000, market: 0, transit: 0, culture: 0, children: 0 });
  eq(r.deduction, 0);
  eq(r.toThreshold, 3000000);
  eq(r.thresholdMet, false);
});

console.log('\n[5] 세율·산출세액');
t('과세표준 1,875만 → 155.25만', function () { eq(C.progressiveTax(18750000), 1552500); });
t('과세표준 3,625만 → 417.75만', function () { eq(C.progressiveTax(36250000), 4177500); });
t('과세표준 6,475만 → 978만', function () { eq(C.progressiveTax(64750000), 9780000); });
t('과세표준 0 → 0', function () { eq(C.progressiveTax(0), 0); });
t('한계세율 3,625만 → 15%', function () { eq(C.marginalRate(36250000), 0.15); });
t('한계세율 6,475만 → 24%', function () { eq(C.marginalRate(64750000), 0.24); });

console.log('\n[6] 근로소득세액공제 (소득세법 §59)');
var emp = C.employmentTaxCredit(4177500, 50000000);
t('산출세액 기준 공제액 1,578,250원', function () { eq(emp.calc, 1578250); });
t('총급여 5,000만 한도는 66만 (최저)', function () { eq(emp.limit, 660000); });
t('적용액 66만', function () { eq(emp.applied, 660000); });
t('총급여 3,000만 한도 74만', function () { eq(C.employmentTaxCredit(900000, 30000000).limit, 740000); });
t('총급여 1억 5,000만 한도 20만', function () { eq(C.employmentTaxCredit(9000000, 150000000).limit, 200000); });

console.log('\n[7] 자녀세액공제');
t('1명 15만', function () { eq(C.childCredit(1).amount, 150000); });
t('2명 30만', function () { eq(C.childCredit(2).amount, 300000); });
t('3명 60만', function () { eq(C.childCredit(3).amount, 600000); });
t('4명 90만', function () { eq(C.childCredit(4).amount, 900000); });

console.log('\n[8] 연금계좌 세액공제');
var pen1 = C.pensionCredit({ gross: 50000000, savings: 5000000, irp: 3000000 });
t('총급여 5,000만 800만 납입 → 15% = 120만', function () {
  eq(pen1.used, 8000000); eq(pen1.credit, 1200000);
});
t('총급여 5,500만 초과 → 한도 900만·12%', function () {
  var r = C.pensionCredit({ gross: 60000000, savings: 6000000, irp: 5000000 });
  eq(r.limit, 9000000); eq(r.used, 9000000); eq(r.credit, 1080000);
});
t('총급여 1억도 연금계좌 한도 900만', function () {
  var r = C.pensionCredit({ gross: 100000000, savings: 6000000, irp: 4000000 });
  eq(r.limit, 9000000); eq(r.used, 9000000); eq(r.credit, 1080000);
});
t('연금저축 단독 600만까지만 인정', function () {
  var r = C.pensionCredit({ gross: 50000000, savings: 8000000, irp: 0 });
  eq(r.used, 6000000); eq(r.credit, 900000);
});

console.log('\n[9] 월세 세액공제');
t('총급여 5,000만·월세 600만 → 17% = 102만', function () {
  eq(C.rentCredit({ gross: 50000000, rent: 6000000 }).credit, 1020000);
});
t('총급여 6,000만·월세 1,200만 → 한도 1,000만×15% = 150만', function () {
  eq(C.rentCredit({ gross: 60000000, rent: 12000000 }).credit, 1500000);
});
t('총급여 8,000만 초과 → 0', function () {
  eq(C.rentCredit({ gross: 85000000, rent: 6000000 }).credit, 0);
});
t('무주택 요건 미충족 → 0', function () {
  var r = C.rentCredit({ gross: 50000000, rent: 6000000, eligible: false });
  eq(r.credit, 0); eq(r.eligible, false);
});

console.log('\n[10] 보장성보험·의료비·교육비·기부금');
t('보장성보험 150만 → 100만 한도 12% = 12만', function () {
  eq(C.insuranceCredit(1500000).credit, 120000);
});
t('의료비 300만(총급여 5,000만) → 초과 150만×15% = 22.5만', function () {
  var r = C.medicalCredit({ gross: 50000000, total: 3000000, noLimit: 0 });
  eq(r.excess, 1500000); eq(r.credit, 225000);
});
t('의료비 250만 중 한도 없는 의료비 200만 → 100만×15%', function () {
  var r = C.medicalCredit({ gross: 50000000, total: 2500000, noLimit: 2000000 });
  eq(r.noLimitUsed, 1000000); eq(r.generalUsed, 0); eq(r.credit, 150000);
});
t('일반 의료비 한도 700만', function () {
  var r = C.medicalCredit({ gross: 50000000, total: 12000000, noLimit: 0 });
  eq(r.generalUsed, 7000000); eq(r.credit, 1050000);
});
t('본인 의료비 500만 + 일반 700만 → 한도 없음', function () {
  var r = C.medicalCredit({ gross: 50000000, total: 12000000, noLimit: 5000000 });
  eq(r.credit, 1575000);
});
t('의료비 문턱 미달 → 0, 남은 금액', function () {
  var r = C.medicalCredit({ gross: 50000000, total: 1000000, noLimit: 0 });
  eq(r.credit, 0); eq(r.toThreshold, 500000);
});
t('교육비 취학전 500만(300만 한도) + 대학 1,000만(900만) + 본인 200만 → 15%', function () {
  var r = C.educationCredit({ pre: 5000000, college: 10000000, self: 2000000 });
  eq(r.preUsed, 3000000); eq(r.collegeUsed, 9000000); eq(r.credit, 2100000);
});
t('기부금 2,000만(근로소득 3,500만) → 한도 1,050만, 15%/30%', function () {
  var r = C.donationCredit({ amount: 20000000, earnedIncome: 35000000 });
  eq(r.limit, 10500000); eq(r.used, 10500000); eq(r.credit, 1650000);
});

console.log('\n[11] 전체 계산 (총급여 5,000만·1인)');
var est = C.estimate({ gross: 50000000, dependents: 1, prepaid: 3000000 });
t('근로소득금액 3,775만', function () { eq(est.earnedIncome, 37750000); });
t('4대보험료 4,858,691원 자동 추정', function () { eq(est.insurance.total, 4858691); });
t('소득공제 합계 6,358,691원', function () { eq(est.deductions.total, 6358691); });
t('과세표준 31,391,309원', function () { eq(est.taxBase, 31391309); });
t('산출세액 3,448,696원', function () { eq(est.calcTax, 3448696); });
t('근로소득세액공제 66만', function () { eq(est.credits.employment.applied, 660000); });
t('표준세액공제 13만 적용', function () { eq(est.credits.standardCredit, 130000); });
t('결정세액 2,658,696원', function () { eq(est.determined, 2658696); });
t('지방소득세 265,869원', function () { eq(est.local, 265869); });
t('환급액(지방세 포함) 375,434원', function () { eq(est.diffWithLocal, 375434); });
t('소득세 환급 341,304 + 지방소득세 34,130', function () {
  eq(est.diff, 341304);
  eq(est.diffWithLocal - est.diff, 34130);
});
t('총부담 2,924,565원', function () { eq(est.totalTax, 2924565); });

console.log('\n[12] 전체 계산 (공제가 많은 경우)');
var est2 = C.estimate({
  gross: 50000000, dependents: 4, children: 2, children9: 2, seniors: 1,
  prepaid: 500000,
  card: { credit: 15000000, debit: 5000000, market: 2000000, transit: 1000000, culture: 500000 },
  rentAmount: 6000000, rentEligible: true,
  pension: { savings: 6000000, irp: 3000000 },
  insuranceAmount: 1000000,
  medical: { total: 3000000, noLimit: 500000 },
  education: { pre: 4000000, college: 0, self: 0 },
  donation: 1000000
});
t('공제를 모두 반영해 결정세액이 0 이상', function () { assert.ok(est2.determined >= 0); });
t('카드 공제 165만', function () { eq(est2.card.deduction, 1650000); });
t('연금계좌 135만', function () { eq(est2.credits.pension.credit, 1350000); });
t('월세 102만', function () { eq(est2.credits.rent.credit, 1020000); });
t('자녀 2명 30만', function () { eq(est2.credits.child.amount, 300000); });
t('특별세액공제가 표준세액공제보다 커서 표준 미적용', function () {
  eq(est2.credits.standardApplied, false);
});
t('한도 달성률 0~100%', function () {
  est2.limits.forEach(function (l) {
    assert.ok(l.pct >= 0 && l.pct <= 100, l.key + ' pct ' + l.pct);
  });
});
t('절세 팁이 1개 이상', function () { assert.ok(est2.tips.length > 0); });

console.log('\n[13] 경계·예외');
t('총급여 0 → 세금 0', function () {
  var r = C.estimate({ gross: 0, dependents: 1 });
  eq(r.calcTax, 0); eq(r.determined, 0);
});
t('소득보다 공제가 크면 과세표준 0', function () {
  var r = C.estimate({ gross: 12000000, dependents: 5, seniors: 2 });
  eq(r.taxBase, 0); eq(r.determined, 0);
});
t('기납부세액 0이면 추가납부로 표시', function () {
  var r = C.estimate({ gross: 50000000, dependents: 1, prepaid: 0 });
  eq(r.refund, false);
  eq(r.diffWithLocal, -2924565);
});
t('세액공제 합계는 산출세액을 넘지 않음', function () {
  var r = C.estimate({
    gross: 30000000, dependents: 1,
    pension: { savings: 6000000, irp: 3000000 },
    insuranceAmount: 1000000, medical: { total: 5000000, noLimit: 5000000 },
    education: { pre: 0, college: 0, self: 3000000 }, donation: 1000000,
    rentAmount: 10000000, rentEligible: true
  });
  assert.ok(r.credits.capped <= r.calcTax);
  eq(r.determined, 0);
});
t('수동 4대보험료 입력이 자동 추정을 대체', function () {
  var r = C.estimate({ gross: 50000000, dependents: 1, insuranceMode: 'manual', insuranceAnnual: 3000000 });
  eq(r.insurance.total, 3000000);
  eq(r.deductions.total, 1500000 + 3000000);
});
t('팁: 카드 문턱 미달 안내가 포함', function () {
  var r = C.estimate({ gross: 50000000, dependents: 1, card: { credit: 5000000 } });
  var has = r.tips.some(function (x) { return x.id === 'card-threshold'; });
  assert.ok(has, 'card-threshold 팁 없음');
});
t('팁: 연금 한도 여유 안내가 포함', function () {
  var r = C.estimate({ gross: 50000000, dependents: 1, pension: { savings: 1000000, irp: 0 } });
  var has = r.tips.some(function (x) { return x.id === 'pension'; });
  assert.ok(has, 'pension 팁 없음');
});
t('팁: 기부금은 절세액을 부풀리지 않는다', function () {
  var r = C.estimate({ gross: 55000000, dependents: 3, donation: 300000 });
  var d = r.tips.filter(function (x) { return x.id === 'donation'; })[0];
  assert.ok(d, 'donation 팁 없음');
  eq(d.gain, 0);
});
t('팁: 신용카드가 문턱을 다 차감하면 추가한도 팁을 내지 않는다', function () {
  var r = C.estimate({ gross: 55000000, dependents: 3, card: { credit: 14000000, debit: 4000000, market: 1000000 } });
  var has = r.tips.some(function (x) { return x.id === 'card-extra'; });
  eq(has, false);
});
t('팁: 남은 세금보다 큰 절세액을 약속하지 않는다', function () {
  var r = C.estimate({ gross: 30000000, dependents: 1, pension: { savings: 6000000, irp: 3000000 } });
  var remainTax = r.calcTax - r.credits.capped;
  r.tips.forEach(function (x) {
    assert.ok(x.gain <= remainTax, x.id + ' gain ' + x.gain + ' > remain ' + remainTax);
  });
});
t('팁: 신용·체크가 모두 차감되면 추가한도 팁을 낸다', function () {
  var r = C.estimate({ gross: 50000000, dependents: 1, card: { credit: 2000000, debit: 1000000, market: 12000000, transit: 4000000 } });
  var has = r.tips.some(function (x) { return x.id === 'card-extra'; });
  eq(has, true);
});

console.log('');
console.log('통과 ' + pass + ' / 실패 ' + fail);
if (fail > 0) process.exit(1);
