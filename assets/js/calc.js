/*!
 * 연말정산 미리계산소 (Year-End Tax Lab) — 계산 엔진
 * 2026년 귀속 연말정산(2027년 1~2월 정산) 기준입니다.
 * 모든 계산은 브라우저 안에서만 실행됩니다. 서버 전송·저장 없음.
 * 근거: 소득세법 제47조·제50조·제55조·제59조·제59조의2·제59조의3·제59조의4,
 *       조세특례제한법 제95조의2·제126조의2 (2026년 시행 조문)
 * 직접 작성한 코드이며 외부 라이브러리를 사용하지 않습니다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.YTLCalc = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ============================================================
    1. 2026년 귀속 기준값
    ============================================================ */
  var RULES = {
    year: 2026,
    settle: '2027년 1~2월',
    /* 종합소득 기본세율 (소득세법 제55조) */
    brackets: [
      { upTo: 14000000, rate: 0.06, ded: 0 },
      { upTo: 50000000, rate: 0.15, ded: 1260000 },
      { upTo: 88000000, rate: 0.24, ded: 5760000 },
      { upTo: 150000000, rate: 0.35, ded: 15440000 },
      { upTo: 300000000, rate: 0.38, ded: 19940000 },
      { upTo: 500000000, rate: 0.40, ded: 25940000 },
      { upTo: 1000000000, rate: 0.42, ded: 35940000 },
      { upTo: Infinity, rate: 0.45, ded: 65940000 }
    ],
    personal: { basic: 1500000, senior: 1000000, disabled: 2000000, singleParent: 1000000, female: 500000 },
    standardCredit: 130000,
    localRate: 0.10,
    card: {
      thresholdRate: 0.25,
      rate: { credit: 0.15, debit: 0.30, market: 0.40, transit: 0.40, culture: 0.30 },
      /* 자녀등 0명 / 1명 / 2명 이상 */
      baseLimitLow: [3000000, 3500000, 4000000],   /* 총급여 7,000만원 이하 */
      baseLimitHigh: [2500000, 2750000, 3000000],  /* 총급여 7,000만원 초과 */
      extraLimitLow: 3000000,
      extraLimitHigh: 2000000,
      grossBreak: 70000000
    },
    medical: { rate: 0.15, thresholdRate: 0.03, generalLimit: 7000000 },
    education: { rate: 0.15, preLimit: 3000000, collegeLimit: 9000000 },
    insurance: { rate: 0.12, limit: 1000000, disabledRate: 0.15, disabledLimit: 1000000 },
    donation: { rate: 0.15, highRate: 0.30, highFrom: 10000000, limitRate: 0.30, religionLimitRate: 0.10 },
    pension: {
      limitLow: 9000000,     /* 연금저축+IRP 합계 900만원 (2023년 귀속부터 소득 구분 없음) */
      limitHigh: 9000000,    /* 총급여와 관계없이 900만원 */
      savingsCap: 6000000,   /* 연금저축 단독 600만원 */
      rateLow: 0.15,
      rateHigh: 0.12,
      grossBreak: 55000000
    },
    rent: {
      limit: 10000000,
      rateLow: 0.17,
      rateHigh: 0.15,
      grossLow: 55000000,
      grossLimit: 80000000
    },
    child: { age: 9, amounts: [0, 150000, 300000, 600000] }, /* 3명 이상은 30만 + 1명당 30만 */
    /* 2026년 4대보험 근로자 부담 (월급계산소와 같은 기준) */
    insuranceRates: {
      pension: 0.0475,
      pensionMinBase: 410000,
      pensionMaxBase: 6590000,
      health: 0.03595,
      ltciOfHealth: 0.1314,
      employment: 0.009
    }
  };

  /* ============================================================
    2. 숫자·표시 유틸
    ============================================================ */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function floorWon(n) { return Math.floor(n + 1e-6); }
  function comma(n) {
    var s = String(Math.round(num(n)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function won(n, withUnit) {
    var s = comma(n);
    return withUnit === false ? s : s + '원';
  }
  function manwon(n) {
    var v = num(n) / 10000;
    var s = (Math.round(v * 10) / 10).toString();
    return s + '만원';
  }
  function pct(n) { return Math.round(num(n) * 1000) / 10; }

  /* ============================================================
    3. 소득공제
    ============================================================ */
  function earnedIncomeDeduction(gross) {
    var g = Math.max(0, num(gross)), d;
    if (g <= 5000000) d = g * 0.7;
    else if (g <= 15000000) d = 3500000 + (g - 5000000) * 0.4;
    else if (g <= 45000000) d = 7500000 + (g - 15000000) * 0.15;
    else if (g <= 100000000) d = 12000000 + (g - 45000000) * 0.05;
    else d = 14750000 + (g - 100000000) * 0.02;
    return floorWon(Math.min(d, 20000000, g));
  }

  function earnedIncome(gross) {
    var g = Math.max(0, num(gross));
    return Math.max(0, g - earnedIncomeDeduction(g));
  }

  /** 인적공제: 기본 1인당 150만원 + 경로우대·장애인·부녀자·한부모 추가공제 */
  function personalDeduction(o) {
    o = o || {};
    var dependents = clamp(Math.round(num(o.dependents)), 1, 20);
    var seniors = clamp(Math.round(num(o.seniors)), 0, dependents);
    var disabled = clamp(Math.round(num(o.disabled)), 0, dependents);
    var basic = dependents * RULES.personal.basic;
    var extra = seniors * RULES.personal.senior + disabled * RULES.personal.disabled;
    var familyType = o.familyType || 'none';
    if (familyType === 'single') extra += RULES.personal.singleParent;
    else if (familyType === 'female') extra += RULES.personal.female;
    return {
      count: dependents,
      basic: basic,
      extra: extra,
      senior: seniors * RULES.personal.senior,
      disabled: disabled * RULES.personal.disabled,
      family: familyType === 'single' ? RULES.personal.singleParent
        : familyType === 'female' ? RULES.personal.female : 0,
      total: basic + extra
    };
  }

  /** 4대보험료 근로자 부담 추정 (국민연금·건강·장기요양·고용) */
  function insuranceEstimate(gross) {
    var g = Math.max(0, num(gross));
    var monthly = g / 12;
    var r = RULES.insuranceRates;
    var pensionBase = clamp(monthly, r.pensionMinBase, r.pensionMaxBase);
    var pension = floorWon(pensionBase * r.pension * 12);
    var health = floorWon(monthly * r.health * 12);
    var ltci = floorWon(health * r.ltciOfHealth);
    var employment = floorWon(g * r.employment);
    return {
      pension: pension,
      health: health,
      ltci: ltci,
      employment: employment,
      total: pension + health + ltci + employment
    };
  }

  function cardLimit(gross, children) {
    var c = clamp(Math.round(num(children)), 0, 2);
    var low = num(gross) <= RULES.card.grossBreak;
    return {
      base: (low ? RULES.card.baseLimitLow : RULES.card.baseLimitHigh)[c],
      extra: low ? RULES.card.extraLimitLow : RULES.card.extraLimitHigh,
      lowIncome: low,
      children: c
    };
  }

  /**
   * 신용카드 등 소득공제.
   * 총급여의 25%를 넘는 사용액을 공제율이 낮은 항목부터 차감합니다
   * (신용카드 → 직불·현금영수증 → 전통시장 → 대중교통 → 문화).
   * 기본한도는 자녀등 수에 따라, 전통시장·대중교통·문화는 별도 추가한도가 붙습니다.
   */
  function cardDeduction(o) {
    o = o || {};
    var gross = Math.max(0, num(o.gross));
    var use = {
      credit: Math.max(0, num(o.credit)),
      debit: Math.max(0, num(o.debit)),
      market: Math.max(0, num(o.market)),
      transit: Math.max(0, num(o.transit)),
      culture: Math.max(0, num(o.culture))
    };
    var total = use.credit + use.debit + use.market + use.transit + use.culture;
    var threshold = floorWon(gross * RULES.card.thresholdRate);
    var excess = Math.max(0, total - threshold);
    var lim = cardLimit(gross, o.children);

    var order = ['credit', 'debit', 'market', 'transit', 'culture'];
    var consumed = { credit: 0, debit: 0, market: 0, transit: 0, culture: 0 };
    var left = excess;
    for (var i = 0; i < order.length; i++) {
      var k = order[i];
      var take = Math.min(left, use[k]);
      consumed[k] = take;
      left -= take;
    }

    var baseCredit = floorWon(
      consumed.credit * RULES.card.rate.credit +
      consumed.debit * RULES.card.rate.debit
    );
    var extraCredit = floorWon(
      consumed.market * RULES.card.rate.market +
      consumed.transit * RULES.card.rate.transit +
      consumed.culture * RULES.card.rate.culture
    );
    var baseApplied = Math.min(baseCredit, lim.base);
    var extraApplied = Math.min(extraCredit, lim.extra);

    return {
      use: use,
      total: total,
      threshold: threshold,
      excess: excess,
      toThreshold: Math.max(0, threshold - total),
      thresholdMet: total > threshold,
      consumed: consumed,
      baseCredit: baseCredit,
      extraCredit: extraCredit,
      baseLimit: lim.base,
      extraLimit: lim.extra,
      baseApplied: baseApplied,
      extraApplied: extraApplied,
      deduction: baseApplied + extraApplied,
      baseRemain: Math.max(0, lim.base - baseApplied),
      extraRemain: Math.max(0, lim.extra - extraApplied)
    };
  }

  /* ============================================================
    4. 세액공제
    ============================================================ */
  function progressiveTax(base) {
    var b = Math.max(0, num(base));
    if (b <= 0) return 0;
    for (var i = 0; i < RULES.brackets.length; i++) {
      var br = RULES.brackets[i];
      if (b <= br.upTo) return floorWon(Math.max(0, b * br.rate - br.ded));
    }
    return 0;
  }

  /** 과세표준 구간의 한계세율 (절세액 추정용) */
  function marginalRate(base) {
    var b = Math.max(0, num(base));
    for (var i = 0; i < RULES.brackets.length; i++) {
      if (b <= RULES.brackets[i].upTo) return RULES.brackets[i].rate;
    }
    return 0.45;
  }

  function employmentTaxCredit(calcTax, gross) {
    var t = Math.max(0, num(calcTax)), g = Math.max(0, num(gross));
    var credit = t <= 1300000 ? t * 0.55 : 715000 + Math.min(t - 1300000, 100000000) * 0.30;
    var limit;
    if (g <= 33000000) limit = 740000;
    else if (g <= 70000000) limit = Math.max(660000, 740000 - (g - 33000000) * 0.008);
    else if (g <= 120000000) limit = Math.max(500000, 660000 - (g - 70000000) * 0.5);
    else limit = Math.max(200000, 500000 - (g - 120000000) * 0.5);
    var applied = Math.min(credit, limit);
    return { calc: floorWon(credit), limit: floorWon(limit), applied: floorWon(applied) };
  }

  function childCredit(count9) {
    var n = clamp(Math.round(num(count9)), 0, 10);
    var amount = n === 0 ? 0 : (n <= 2 ? RULES.child.amounts[n] : 300000 + (n - 2) * 300000);
    return { count: n, amount: amount };
  }

  /**
   * 연금계좌 세액공제: 연금저축 600만원 + IRP를 합쳐 900만원(소득 구분 없음).
   * 연금저축 단독으로는 600만원까지만 인정됩니다. 공제율만 총급여 5,500만원 기준으로 갈립니다.
   */
  function pensionCredit(o) {
    o = o || {};
    var gross = Math.max(0, num(o.gross));
    var savings = Math.max(0, num(o.savings));
    var irp = Math.max(0, num(o.irp));
    var low = gross <= RULES.pension.grossBreak;
    var limit = low ? RULES.pension.limitLow : RULES.pension.limitHigh;
    var rate = low ? RULES.pension.rateLow : RULES.pension.rateHigh;
    var savingsOk = Math.min(savings, RULES.pension.savingsCap);
    var used = Math.min(savingsOk + irp, limit);
    var credit = floorWon(used * rate);
    return {
      savings: savings, irp: irp, used: used, limit: limit, rate: rate,
      remain: Math.max(0, limit - used), credit: credit,
      paidTotal: savings + irp,
      overLimit: Math.max(0, savings + irp - used)
    };
  }

  /** 월세액 세액공제: 연 1,000만원 한도, 총급여 5,500만 이하 17% / 8,000만 이하 15% */
  function rentCredit(o) {
    o = o || {};
    var gross = Math.max(0, num(o.gross));
    var rent = Math.max(0, num(o.rent));
    var eligible = o.eligible !== false;
    var limit = RULES.rent.limit;
    if (!eligible || rent <= 0 || gross > RULES.rent.grossLimit) {
      return {
        rent: rent, eligible: eligible && gross <= RULES.rent.grossLimit,
        used: 0, limit: limit, rate: 0, credit: 0,
        remain: Math.max(0, limit - Math.min(rent, limit)),
        reason: !eligible ? '무주택 세대 요건 미충족' : (gross > RULES.rent.grossLimit ? '총급여 8,000만원 초과' : '월세액 없음')
      };
    }
    var rate = gross <= RULES.rent.grossLow ? RULES.rent.rateLow : RULES.rent.rateHigh;
    var used = Math.min(rent, limit);
    return {
      rent: rent, eligible: true, used: used, limit: limit, rate: rate,
      credit: floorWon(used * rate), remain: Math.max(0, limit - used), reason: ''
    };
  }

  function insuranceCredit(amount) {
    var a = Math.max(0, num(amount));
    var used = Math.min(a, RULES.insurance.limit);
    return {
      amount: a, used: used, limit: RULES.insurance.limit,
      rate: RULES.insurance.rate, credit: floorWon(used * RULES.insurance.rate),
      remain: Math.max(0, RULES.insurance.limit - used)
    };
  }

  /**
   * 의료비 세액공제: (의료비 - 총급여 3%) × 15%.
   * 본인·6세 이하·65세 이상·장애인 의료비는 한도가 없고,
   * 그 밖의 부양가족 의료비는 연 700만원까지입니다.
   */
  function medicalCredit(o) {
    o = o || {};
    var gross = Math.max(0, num(o.gross));
    var total = Math.max(0, num(o.total));
    var noLimit = clamp(num(o.noLimit), 0, total);
    var threshold = floorWon(gross * RULES.medical.thresholdRate);
    var excess = Math.max(0, total - threshold);
    var noLimitUsed = Math.min(noLimit, excess);
    var generalExcess = Math.max(0, excess - noLimitUsed);
    var generalUsed = Math.min(generalExcess, RULES.medical.generalLimit);
    var credit = floorWon((noLimitUsed + generalUsed) * RULES.medical.rate);
    return {
      total: total, noLimit: noLimit, threshold: threshold, excess: excess,
      noLimitUsed: noLimitUsed,
      toThreshold: Math.max(0, threshold - total),
      generalLimit: RULES.medical.generalLimit,
      generalUsed: generalUsed,
      generalRemain: Math.max(0, RULES.medical.generalLimit - generalUsed),
      rate: RULES.medical.rate,
      credit: credit,
      droppedByLimit: Math.max(0, generalExcess - generalUsed)
    };
  }

  /** 교육비 15%: 취학 전·초중고 1인 300만, 대학생 1인 900만, 본인은 한도 없음 */
  function educationCredit(o) {
    o = o || {};
    var pre = Math.max(0, num(o.pre));
    var college = Math.max(0, num(o.college));
    var self = Math.max(0, num(o.self));
    var preUsed = Math.min(pre, RULES.education.preLimit);
    var collegeUsed = Math.min(college, RULES.education.collegeLimit);
    var totalCredit = floorWon((preUsed + collegeUsed + self) * RULES.education.rate);
    return {
      pre: pre, college: college, self: self,
      preUsed: preUsed, collegeUsed: collegeUsed, selfUsed: self,
      preLimit: RULES.education.preLimit, collegeLimit: RULES.education.collegeLimit,
      rate: RULES.education.rate,
      credit: totalCredit,
      preRemain: Math.max(0, RULES.education.preLimit - preUsed),
      collegeRemain: Math.max(0, RULES.education.collegeLimit - collegeUsed)
    };
  }

  /** 기부금 15% (1,000만원 초과분 30%), 한도는 근로소득금액의 30% */
  function donationCredit(o) {
    o = o || {};
    var amount = Math.max(0, num(o.amount));
    var income = Math.max(0, num(o.earnedIncome));
    var limit = floorWon(income * RULES.donation.limitRate);
    var used = Math.min(amount, limit);
    var low = Math.min(used, RULES.donation.highFrom);
    var high = Math.max(0, used - RULES.donation.highFrom);
    var credit = floorWon(low * RULES.donation.rate + high * RULES.donation.highRate);
    return {
      amount: amount, limit: limit, used: used, credit: credit,
      remain: Math.max(0, limit - used),
      droppedByLimit: Math.max(0, amount - used)
    };
  }

  /* ============================================================
    5. 전체 계산
    ============================================================ */
  function estimate(input) {
    var o = input || {};
    var gross = Math.max(0, num(o.gross));
    var dependents = clamp(Math.round(num(o.dependents == null ? 1 : o.dependents)), 1, 20);
    var children = clamp(Math.round(num(o.children)), 0, dependents - 1);
    var children9 = clamp(Math.round(num(o.children9)), 0, children);
    var prepaid = Math.max(0, num(o.prepaid));

    var earned = earnedIncomeDeduction(gross);
    var income = Math.max(0, gross - earned);
    var personal = personalDeduction({
      dependents: dependents,
      seniors: o.seniors,
      disabled: o.disabled,
      familyType: o.familyType
    });

    var insAuto = insuranceEstimate(gross);
    var insMode = o.insuranceMode === 'manual' ? 'manual' : 'auto';
    var insTotal = insMode === 'manual' ? Math.max(0, num(o.insuranceAnnual)) : insAuto.total;

    var card = cardDeduction({
      gross: gross,
      children: children,
      credit: o.card && o.card.credit,
      debit: o.card && o.card.debit,
      market: o.card && o.card.market,
      transit: o.card && o.card.transit,
      culture: o.card && o.card.culture
    });

    var totalDeductions = personal.total + insTotal + card.deduction;
    var taxBaseRaw = Math.max(0, income - totalDeductions);
    var taxBase = taxBaseRaw; /* 과세표준: 원 단위 그대로 사용 */
    var calcTax = progressiveTax(taxBase);

    /* --- 세액공제 --- */
    var emp = employmentTaxCredit(calcTax, gross);
    var child = childCredit(children9);
    var pension = pensionCredit({ gross: gross, savings: o.pension && o.pension.savings, irp: o.pension && o.pension.irp });
    var insu = insuranceCredit(o.insuranceAmount);
    var med = medicalCredit({ gross: gross, total: o.medical && o.medical.total, noLimit: o.medical && o.medical.noLimit });
    var edu = educationCredit({
      pre: o.education && o.education.pre,
      college: o.education && o.education.college,
      self: o.education && o.education.self
    });
    var don = donationCredit({ amount: o.donation, earnedIncome: income });
    var rent = rentCredit({ gross: gross, rent: o.rentAmount, eligible: o.rentEligible !== false });

    var specialSum = pension.credit + insu.credit + med.credit + edu.credit + don.credit + rent.credit;
    var standardApplied = specialSum < RULES.standardCredit;
    var specialApplied = standardApplied ? 0 : specialSum;
    var standardCredit = standardApplied ? RULES.standardCredit : 0;

    var creditSum = emp.applied + child.amount + specialApplied + standardCredit;
    var creditsCapped = Math.min(creditSum, calcTax);
    var determined = Math.max(0, calcTax - creditsCapped);
    var local = floorWon(determined * RULES.localRate);
    var totalTax = determined + local;

    var diff = prepaid - determined;       /* 소득세 기준. 양수: 환급, 음수: 추가납부 */
    /* 회사는 소득세의 10%를 지방소득세로 함께 뗐으므로, 환급·추가납부도 10%를 함께 계산합니다. */
    var diffAbs = Math.abs(diff);
    var diffLocal = diffAbs > 0 ? floorWon(diffAbs * RULES.localRate) : 0;
    var diffWithLocal = diff === 0 ? 0 : (diff > 0 ? 1 : -1) * (diffAbs + diffLocal);

    var mr = marginalRate(taxBase);

    /* --- 한도 달성률 --- */
    var limits = [];
    limits.push({
      key: 'cardBase', label: '신용카드 기본한도', used: card.baseApplied, limit: card.baseLimit,
      hint: '체크카드·현금영수증 30%로 채우면 유리합니다.'
    });
    limits.push({
      key: 'cardExtra', label: '전통시장·대중교통·문화 추가한도', used: card.extraApplied, limit: card.extraLimit,
      hint: '전통시장·대중교통 40%, 도서·공연 30%'
    });
    if (card.total > 0) {
      limits.push({
        key: 'cardThreshold', label: '총급여 25% 문턱', used: Math.min(card.total, card.threshold), limit: card.threshold,
        hint: card.thresholdMet ? '문턱을 넘었습니다.' : '문턱을 넘어야 공제가 시작됩니다.'
      });
    }
    if (pension.paidTotal > 0) {
      limits.push({ key: 'pension', label: '연금저축·IRP 납입', used: pension.used, limit: pension.limit, hint: '12월 31일 입금분까지 인정됩니다.' });
    }
    if (insu.amount > 0) {
      limits.push({ key: 'insurance', label: '보장성보험료', used: insu.used, limit: insu.limit, hint: '연 100만원까지 12%' });
    }
    if (med.total > 0 && med.excess > 0) {
      limits.push({ key: 'medical', label: '의료비(일반 부양가족 한도)', used: med.generalUsed, limit: med.generalLimit, hint: '본인·6세 이하·65세 이상·장애인은 한도 없음' });
    } else if (med.total > 0) {
      limits.push({ key: 'medicalThreshold', label: '의료비 3% 문턱', used: med.total, limit: med.threshold, hint: '총급여의 3%를 넘어야 공제가 시작됩니다.' });
    }
    if (edu.pre > 0) {
      limits.push({ key: 'eduPre', label: '교육비(취학 전·초중고)', used: edu.preUsed, limit: edu.preLimit, hint: '1인당 연 300만원' });
    }
    if (edu.college > 0) {
      limits.push({ key: 'eduCollege', label: '교육비(대학생)', used: edu.collegeUsed, limit: edu.collegeLimit, hint: '1인당 연 900만원' });
    }
    if (rent.rent > 0) {
      limits.push({ key: 'rent', label: '월세액', used: rent.used, limit: rent.limit, hint: '연 1,000만원까지' });
    }
    if (don.amount > 0) {
      limits.push({ key: 'donation', label: '기부금', used: don.used, limit: don.limit, hint: '근로소득금액의 30%까지' });
    }
    limits = limits.map(function (l) {
      var p = l.limit > 0 ? Math.min(100, Math.round((l.used / l.limit) * 100)) : 0;
      return { key: l.key, label: l.label, used: l.used, limit: l.limit, hint: l.hint, pct: p };
    });

    var tips = buildTips({
      gross: gross, margin: mr, card: card, pension: pension, insu: insu, med: med,
      edu: edu, don: don, rent: rent, specialSum: specialSum, standardApplied: standardApplied,
      dependents: dependents, children: children, children9: children9, prepaid: prepaid, calcTax: calcTax,
      headroom: Math.max(0, calcTax - creditsCapped)
    });

    return {
      ok: true,
      gross: gross,
      prepaid: prepaid,
      dependents: dependents,
      children: children,
      children9: children9,
      earnedDeduction: earned,
      earnedIncome: income,
      personal: personal,
      insurance: {
        mode: insMode,
        auto: insAuto,
        total: insTotal
      },
      card: card,
      deductionTotal: earned + personal.total + insTotal + card.deduction,
      deductions: {
        personal: personal.total,
        insurance: insTotal,
        card: card.deduction,
        total: personal.total + insTotal + card.deduction
      },
      taxBase: taxBase,
      calcTax: calcTax,
      marginalRate: mr,
      credits: {
        employment: emp,
        child: child,
        pension: pension,
        insurance: insu,
        medical: med,
        education: edu,
        donation: don,
        rent: rent,
        specialSum: specialSum,
        specialApplied: specialApplied,
        standardApplied: standardApplied,
        standardCredit: standardCredit,
        sum: creditSum,
        capped: creditsCapped
      },
      determined: determined,
      local: local,
      totalTax: totalTax,
      diff: diff,
      diffWithLocal: diffWithLocal,
      refund: diffWithLocal > 0,
      limits: limits,
      tips: tips
    };
  }

  /* ============================================================
    6. 12월 막판 절세 팁
    ============================================================ */
  function buildTips(c) {
    var tips = [];
    var afterTax = 1 + RULES.localRate; /* 세액공제는 지방소득세 10%까지 함께 줄어듭니다 */
    var headroom = Math.max(0, num(c.headroom)); /* 결정세액이 0이 되면 더 줄어들 세금이 없습니다 */
    var cap = function (g) { return Math.min(Math.max(0, g), headroom); };
    var gain;

    /* 1) 카드 문턱 미달 */
    if (c.card.total > 0 && !c.card.thresholdMet) {
      tips.push({
        id: 'card-threshold', weight: 90, gain: 0,
        title: '카드 공제 문턱까지 ' + won(c.card.toThreshold) + ' 남았습니다',
        body: '총급여의 25%(' + won(c.card.threshold) + ')를 넘게 써야 소득공제가 시작됩니다. 12월에 예정된 지출을 체크카드·현금영수증으로 결제하면 30% 공제율로 문턱을 넘길 수 있습니다.'
      });
    }

    /* 2) 카드 기본한도 여유 */
    if (c.card.thresholdMet && c.card.baseRemain > 0) {
      gain = cap(floorWon(c.card.baseRemain * c.margin * afterTax));
      tips.push({
        id: 'card-base', weight: 80, gain: gain,
        title: '카드 기본한도 ' + won(c.card.baseRemain) + ' 남았습니다',
        body: '쓸 돈이 남아 있다면 체크카드·현금영수증으로 약 ' + won(Math.ceil(c.card.baseRemain / RULES.card.rate.debit)) +
          '을 결제할 때 한도가 채워집니다. 그만큼 소득공제가 늘어 세금이 최대 ' + won(gain) + ' 줄어듭니다(지방소득세 포함).'
      });
    }

    /* 3) 전통시장·대중교통 추가한도 — 신용·체크 사용분이 이미 다 차감된 경우에만 추가 결제가 40%로 인정됩니다 */
    var normalFilled = c.card.consumed.credit >= c.card.use.credit - 1 && c.card.consumed.debit >= c.card.use.debit - 1;
    if (c.card.extraRemain > 0 && c.card.excess > 0 && normalFilled) {
      gain = cap(floorWon(c.card.extraRemain * c.margin * afterTax));
      tips.push({
        id: 'card-extra', weight: 70, gain: gain,
        title: '전통시장·대중교통 한도 ' + won(c.card.extraRemain) + ' 남았습니다',
        body: '전통시장·대중교통은 40%로 공제됩니다. 12월 장보기·대중교통 이용분을 이 카드들로 결제하면 세금이 최대 ' + won(gain) + ' 줄어듭니다.'
      });
    }

    /* 4) 연금계좌 */
    if (c.pension.remain > 0) {
      gain = cap(floorWon(c.pension.remain * c.pension.rate * afterTax));
      tips.push({
        id: 'pension', weight: 95, gain: gain,
        title: '연금저축·IRP ' + won(c.pension.remain) + ' 더 넣을 수 있습니다',
        body: '올해 안에 넣으면 ' + pct(c.pension.rate) + '% 세액공제로 세금이 약 ' + won(gain) +
          ' 줄어듭니다. 금융사 마감이 12월 말에 몰리니 12월 26일 전후로 입금을 마치세요. 중도 인출하면 감면받은 세금이 다시 부과됩니다.'
      });
    } else if (c.pension.paidTotal > 0) {
      tips.push({
        id: 'pension-full', weight: 30, gain: 0,
        title: '연금계좌 한도를 모두 채웠습니다',
        body: '납입 한도 ' + won(c.pension.limit) + '을 채워 세액공제를 최대로 받았습니다. 추가 납입은 공제되지 않습니다.'
      });
    }

    /* 5) 월세 */
    if (c.rent.rent > 0 && c.rent.eligible && c.rent.remain > 0) {
      tips.push({
        id: 'rent', weight: 60, gain: 0,
        title: '월세 세액공제, 12월분까지 챙기세요',
        body: '12월 월세까지 계좌이체로 납부하고 영수증을 남기세요. 연 1,000만원 한도에서 ' + pct(c.rent.rate) + '%가 세액공제됩니다(한도 ' + won(c.rent.remain) + ' 남음). 카드로 낸 월세는 카드 공제와 중복되지 않습니다.'
      });
    }
    if (c.rent.rent > 0 && !c.rent.eligible) {
      tips.push({
        id: 'rent-ineligible', weight: 40, gain: 0,
        title: '월세 세액공제 요건을 확인하세요',
        body: '무주택 세대주(또는 세대주가 공제를 받지 않는 세대원)여야 하고, 임대차계약서 주소와 주민등록 주소가 같아야 합니다. ' + (c.rent.reason || '')
      });
    }

    /* 6) 의료비 */
    if (c.med.total > 0 && c.med.excess <= 0) {
      tips.push({
        id: 'medical-threshold', weight: 50, gain: 0,
        title: '의료비 문턱까지 ' + won(c.med.toThreshold) + ' 남았습니다',
        body: '총급여의 3%(' + won(c.med.threshold) + ')를 넘는 의료비만 공제됩니다. 12월에 예정된 진료·약값이 있다면 연내에 결제하세요. 실손보험금으로 돌려받은 금액은 빼야 합니다.'
      });
    } else if (c.med.total > 0 && c.med.generalRemain > 0 && c.med.excess > 0) {
      tips.push({
        id: 'medical', weight: 45, gain: 0,
        title: '의료비 한도 ' + won(c.med.generalRemain) + ' 남았습니다',
        body: '일반 부양가족 의료비는 연 700만원까지 15% 공제됩니다. 한도를 넘긴 의료비는 공제되지 않으니, 배우자·자녀 몫을 누구에게 모을지 정하세요.'
      });
    }

    /* 7) 보장성보험 */
    if (c.insu.amount > 0 && c.insu.remain > 0) {
      gain = cap(floorWon(c.insu.remain * RULES.insurance.rate * afterTax));
      tips.push({
        id: 'insurance', weight: 35, gain: gain,
        title: '보장성보험료 ' + won(c.insu.remain) + ' 남았습니다',
        body: '연 100만원까지 12% 세액공제됩니다. 12월에 낼 보험료가 있다면 연내 납입하세요. 저축성·변액보험은 대상이 아닙니다.'
      });
    }

    /* 8) 교육비 */
    if (c.edu.preRemain > 0 && c.edu.pre > 0) {
      tips.push({
        id: 'edu-pre', weight: 30, gain: 0,
        title: '교육비 한도 ' + won(c.edu.preRemain) + ' 남았습니다',
        body: '취학 전·초중고 자녀는 1인당 300만원까지 15% 공제됩니다. 12월 학원비·교재비를 연내 결제하고 납입증명서를 챙기세요.'
      });
    }

    /* 9) 기부금 */
    if (c.don.amount > 0) {
      tips.push({
        id: 'donation', weight: 55, gain: 0,
        title: '기부금 영수증을 12월 31일까지',
        body: '올해 기부한 금액은 15%(1,000만원 초과분 30%) 세액공제됩니다. 12월 31일까지 납부·영수증 발급을 마치세요. 세금을 아끼려고 기부액을 늘리는 것은 남는 장사가 아니니, 이미 정한 기부만 챙기면 됩니다.'
      });
    }

    /* 10) 표준세액공제 */
    if (c.standardApplied && c.specialSum > 0) {
      tips.push({
        id: 'standard', weight: 65, gain: cap(floorWon((RULES.standardCredit - c.specialSum) * afterTax)),
        title: '표준세액공제 13만원이 더 큽니다',
        body: '지금 입력한 세액공제 합계(' + won(c.specialSum) + ')보다 표준세액공제 13만원이 큽니다. 특별세액공제를 포기하고 표준세액공제를 받는 편이 유리합니다.'
      });
    }

    /* 11) 자녀 9세 미만 */
    if (c.children > c.children9) {
      tips.push({
        id: 'child-age', weight: 20, gain: 0,
        title: '2026년 자녀세액공제는 만 9세 이상부터',
        body: '자녀 ' + (c.children - c.children9) + '명은 카드 소득공제 한도에는 포함되지만 자녀세액공제 대상은 아닙니다. 2027년부터는 만 10세 이상으로 기준이 올라갑니다.'
      });
    }

    /* 12) 부양가족 */
    if (c.dependents <= 1) {
      tips.push({
        id: 'dependents', weight: 55, gain: cap(floorWon(RULES.personal.basic * c.margin * afterTax)),
        title: '부양가족 1명당 150만원 소득공제',
        body: '부모님·자녀를 기본공제 대상자로 올리면 1명당 150만원이 소득공제됩니다. 소득금액 100만원(총급여 500만원) 이하여야 하고, 형제자매 중 한 명만 올릴 수 있습니다.'
      });
    }

    /* 13) 기납부세액 미입력 */
    if (c.prepaid <= 0) {
      tips.push({
        id: 'prepaid', weight: 85, gain: 0,
        title: '기납부세액을 넣으면 환급액까지 보입니다',
        body: '회사 원천징수영수증의 1~11월 소득세 누계에 12월 예상분을 더해 넣으면 예상 환급·추가납부액을 계산합니다.'
      });
    }

    /* 14) 12월 31일 마감 */
    tips.push({
      id: 'deadline', weight: 10, gain: 0,
      title: '12월 31일이 공제의 마지막 날입니다',
      body: '카드 사용·의료비·교육비·기부금·연금계좌 납입은 12월 31일까지의 지출로 정해집니다. 신용카드 결제일이 1월로 넘어가면 올해 사용액에서 빠집니다.'
    });

    /* 결정세액이 이미 0원이면 더 줄어들 세금이 없으므로, 절세액 팁 대신 안내만 남깁니다. */
    if (headroom <= 0) {
      var zero = {
        id: 'zero-tax', weight: 100, gain: 0,
        title: '결정세액이 이미 0원입니다',
        body: '공제를 더 챙겨도 돌려받을 세금은 늘지 않습니다. 회사가 뗀 기납부세액이 있다면 전액 환급되고, 없다면 환급액도 0원입니다. 내년을 위해 공제 항목은 그대로 챙겨 두세요.'
      };
      tips = [zero].concat(tips.filter(function (t) {
        return t.id === 'prepaid' || t.id === 'deadline';
      }));
    }

    tips.sort(function (a, b) {
      if (b.gain !== a.gain) return b.gain - a.gain;
      return b.weight - a.weight;
    });
    return tips;
  }

  return {
    RULES: RULES,
    num: num,
    comma: comma,
    won: won,
    manwon: manwon,
    pct: pct,
    earnedIncomeDeduction: earnedIncomeDeduction,
    earnedIncome: earnedIncome,
    personalDeduction: personalDeduction,
    insuranceEstimate: insuranceEstimate,
    cardLimit: cardLimit,
    cardDeduction: cardDeduction,
    progressiveTax: progressiveTax,
    marginalRate: marginalRate,
    employmentTaxCredit: employmentTaxCredit,
    childCredit: childCredit,
    pensionCredit: pensionCredit,
    rentCredit: rentCredit,
    insuranceCredit: insuranceCredit,
    medicalCredit: medicalCredit,
    educationCredit: educationCredit,
    donationCredit: donationCredit,
    estimate: estimate,
    buildTips: buildTips
  };
});
