/*!
 * 연말정산 미리계산소 — 화면 동작
 * 서버 요청 없음 · 외부 라이브러리 없음 · 입력값은 브라우저 밖으로 나가지 않습니다.
 */
(function () {
  'use strict';
  var C = window.YTLCalc;
  if (!C) return;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var won = C.won;

  var MONEY_IDS = [
    'gross', 'prepaid', 'ins-manual',
    'card-credit', 'card-debit', 'card-market', 'card-transit', 'card-culture',
    'rent-amount', 'pen-savings', 'pen-irp', 'insure-amount',
    'med-total', 'med-nolimit', 'edu-pre', 'edu-college', 'edu-self', 'donation'
  ];

  /* ---------- 입력값 읽기 ---------- */
  function moneyVal(id) {
    var el = document.getElementById(id);
    return el ? C.num(el.value) : 0;
  }
  function intVal(id, dflt) {
    var el = document.getElementById(id);
    if (!el) return dflt || 0;
    var v = parseInt(String(el.value).replace(/[^0-9]/g, ''), 10);
    return isFinite(v) ? v : (dflt || 0);
  }
  function checked(id) {
    var el = document.getElementById(id);
    return !!(el && el.checked);
  }

  function readInput() {
    return {
      gross: moneyVal('gross'),
      prepaid: moneyVal('prepaid'),
      dependents: Math.max(1, intVal('dependents', 1)),
      children: intVal('children', 0),
      children9: intVal('children9', 0),
      seniors: intVal('seniors', 0),
      disabled: intVal('disabled', 0),
      familyType: (document.getElementById('familyType') || {}).value || 'none',
      insuranceMode: checked('ins-auto') ? 'auto' : 'manual',
      insuranceAnnual: moneyVal('ins-manual'),
      card: {
        credit: moneyVal('card-credit'),
        debit: moneyVal('card-debit'),
        market: moneyVal('card-market'),
        transit: moneyVal('card-transit'),
        culture: moneyVal('card-culture')
      },
      rentAmount: moneyVal('rent-amount'),
      rentEligible: checked('rent-eligible'),
      pension: { savings: moneyVal('pen-savings'), irp: moneyVal('pen-irp') },
      insuranceAmount: moneyVal('insure-amount'),
      medical: { total: moneyVal('med-total'), noLimit: moneyVal('med-nolimit') },
      education: { pre: moneyVal('edu-pre'), college: moneyVal('edu-college'), self: moneyVal('edu-self') },
      donation: moneyVal('donation')
    };
  }

  /* ---------- 금액 입력 서식 ---------- */
  function bindMoney(input) {
    if (!input) return;
    input.addEventListener('input', function () {
      var raw = input.value.replace(/[^0-9]/g, '').slice(0, 13);
      input.value = raw ? C.comma(Number(raw)) : '';
      calc();
    });
  }

  /* ---------- 토스트 ---------- */
  var toastEl = null, toastTimer = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2300);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { toast('결과를 복사했습니다.'); })
        .catch(function () { fallbackCopy(text); });
    }
    fallbackCopy(text);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('결과를 복사했습니다.'); }
    catch (e) { toast('복사에 실패했습니다. 화면에서 직접 선택해 주세요.'); }
    document.body.removeChild(ta);
  }

  /* ---------- 결과 조각 ---------- */
  function kv(rows) {
    return '<dl class="kv">' + rows.map(function (r) {
      return '<div class="kv-row' + (r.minor ? ' minor' : '') + (r.total ? ' total' : '') + '">' +
        '<dt>' + r.k + '</dt><dd' + (r.cls ? ' class="' + r.cls + '"' : '') + '>' + r.v + '</dd></div>';
    }).join('') + '</dl>';
  }

  function detailTable(rows) {
    return '<table class="dl"><tbody>' + rows.map(function (r) {
      return '<tr' + (r.sum ? ' class="sum"' : '') + '><th scope="row">' + r.k + '</th><td>' + r.v + '</td></tr>';
    }).join('') + '</tbody></table>';
  }

  function big(amount, cls) {
    return '<p class="res-big' + (cls ? ' ' + cls : '') + '">' + C.comma(amount) + '<span class="won-unit">원</span></p>';
  }

  function money(n) { return C.comma(n) + '원'; }
  function minus(n) { return n > 0 ? '−' + C.comma(n) + '원' : '0원'; }

  /* ---------- 렌더: 결과 ---------- */
  var last = null;

  function renderEmpty() {
    var box = $('#ytl-result');
    box.innerHTML = '<div class="res-head"><p class="res-label">예상 결과</p><span class="res-tag">2026년 귀속</span></div>' +
      '<p class="res-big" style="color:var(--ink-3);font-size:26px">총급여를 입력해 주세요</p>' +
      '<p class="res-sub">총급여만 넣어도 예상 결정세액과 공제 한도를 계산합니다. <b>예시로 채우기</b>를 누르면 총급여 5,500만원·자녀 1명 기준으로 먼저 둘러볼 수 있습니다.</p>' +
      '<div class="res-divider"></div>' +
      '<p class="res-note">입력한 급여와 지출은 서버로 전송되지 않고 이 화면 안에서만 계산됩니다.</p>';
    $('#ytl-meter-card').hidden = true;
    $('#ytl-tip-card').hidden = true;
    last = null;
  }

  function renderResult(est) {
    var box = $('#ytl-result');
    var hasPrepaid = est.prepaid > 0;
    var head, tag, cls, sub, note;

    if (hasPrepaid) {
      if (est.diffWithLocal > 0) {
        head = est.diffWithLocal;
        tag = '<span class="res-tag green">환급 예상</span>';
        cls = 'refund';
        sub = '기납부세액 ' + money(est.prepaid) + '보다 결정세액이 ' + money(est.determined) + ' 적습니다.';
      } else if (est.diffWithLocal < 0) {
        head = -est.diffWithLocal;
        tag = '<span class="res-tag warn">추가납부 예상</span>';
        cls = 'due';
        sub = '기납부세액 ' + money(est.prepaid) + '보다 결정세액이 ' + money(est.determined) + ' 많습니다.';
      } else {
        head = 0;
        tag = '<span class="res-tag">본전</span>';
        cls = '';
        sub = '기납부세액과 결정세액이 같습니다.';
      }
      note = '<p class="res-sub">지방소득세까지 포함한 금액입니다. 회사 정산 방식에 따라 차이가 날 수 있습니다.</p>';
    } else {
      head = est.determined;
      tag = '<span class="res-tag">예상 결정세액</span>';
      cls = '';
      sub = '지방소득세 ' + money(est.local) + ', 총부담은 ' + money(est.totalTax) + '입니다.';
      note = '<p class="res-sub">기납부세액을 넣으면 환급·추가납부액까지 계산합니다.</p>';
    }

    var html = '';
    html += '<div class="res-head"><p class="res-label">' + (hasPrepaid ? '예상 환급·추가납부' : '2026년 귀속 예상') + '</p>' + tag + '</div>';
    html += big(head, cls);
    html += sub;
    html += note;
    html += '<div class="res-divider"></div>';

    html += kv([
      { k: '총급여', v: money(est.gross) },
      { k: '근로소득공제', v: minus(est.earnedDeduction) },
      { k: '소득공제 합계 (인적·4대보험·카드)', v: minus(est.deductions.total) },
      { k: '과세표준', v: money(est.taxBase), cls: 'em' },
      { k: '산출세액', v: money(est.calcTax) },
      { k: '세액공제 합계', v: minus(est.credits.capped) },
      { k: '결정세액', v: money(est.determined), cls: 'em' },
      { k: '지방소득세 (10%)', v: money(est.local) },
      { k: '총부담', v: money(est.totalTax), total: true },
      { k: '기납부세액 (소득세)', v: money(est.prepaid), minor: true }
    ].concat(hasPrepaid ? [
      { k: (est.diff >= 0 ? '환급 ' : '추가납부 ') + '소득세', v: money(Math.abs(est.diff)), minor: true },
      { k: (est.diff >= 0 ? '환급 ' : '추가납부 ') + '지방소득세', v: money(Math.abs(est.diffWithLocal) - Math.abs(est.diff)), minor: true }
    ] : []));

    /* 실효·한계세율 */
    var effective = est.gross > 0 ? (est.totalTax / est.gross) * 100 : 0;
    html += '<p class="res-note"><strong>실효세율 ' + (Math.round(effective * 10) / 10) + '%</strong>' +
      ' · 내 과세표준 구간의 한계세율은 ' + C.pct(est.marginalRate) + '%입니다. 소득공제 1만원은 약 ' +
      money(Math.round(10000 * est.marginalRate * 1.1)) + ', 세액공제 1만원은 ' + money(11000) + '의 세금을 줄입니다.' +
      (est.credits.standardApplied && est.credits.specialSum > 0
        ? ' <br><b>표준세액공제 13만원</b>이 입력한 세액공제 합계(' + money(est.credits.specialSum) + ')보다 커서 표준세액공제를 적용했습니다.'
        : '') +
      '</p>';

    /* 계산 과정 */
    var rows = [];
    rows.push({ k: '근로소득공제', v: money(est.earnedDeduction) });
    rows.push({ k: '　인적공제 (부양가족 ' + est.personal.count + '명)', v: money(est.personal.total) });
    rows.push({ k: '　4대보험료 (' + (est.insurance.mode === 'auto' ? '자동 추정' : '직접 입력') + ')', v: money(est.insurance.total) });
    rows.push({ k: '　신용카드 등 소득공제', v: money(est.card.deduction) });
    rows.push({ k: '소득공제 합계', v: money(est.deductions.total), sum: true });
    rows.push({ k: '과세표준', v: money(est.taxBase), sum: true });
    rows.push({ k: '산출세액', v: money(est.calcTax), sum: true });
    rows.push({ k: '근로소득세액공제 (한도 ' + money(est.credits.employment.limit) + ')', v: money(est.credits.employment.applied) });
    rows.push({ k: '자녀세액공제 (' + est.credits.child.count + '명)', v: money(est.credits.child.amount) });
    rows.push({ k: '연금계좌 세액공제', v: money(est.credits.pension.credit) });
    rows.push({ k: '보장성보험료 세액공제', v: money(est.credits.insurance.credit) });
    rows.push({ k: '의료비 세액공제', v: money(est.credits.medical.credit) });
    rows.push({ k: '교육비 세액공제', v: money(est.credits.education.credit) });
    rows.push({ k: '기부금 세액공제', v: money(est.credits.donation.credit) });
    rows.push({ k: '월세 세액공제', v: money(est.credits.rent.credit) });
    rows.push({ k: '표준세액공제', v: money(est.credits.standardCredit) });
    rows.push({ k: '세액공제 합계', v: money(est.credits.capped), sum: true });
    rows.push({ k: '결정세액', v: money(est.determined), sum: true });

    html += '<details class="bd"><summary>계산 과정 자세히 보기</summary>' +
      detailTable(rows) +
      '<p class="res-note">카드 사용액 ' + money(est.card.total) + ' 중 문턱(' + money(est.card.threshold) + ')을 넘긴 ' +
      money(est.card.excess) + '이 공제 대상입니다. 기본한도 ' + money(est.card.baseLimit) + ', 추가한도 ' + money(est.card.extraLimit) + '.</p>' +
      '</details>';

    box.innerHTML = html;
    last = est;
  }

  /* ---------- 렌더: 한도 달성률 ---------- */
  function renderMeters(est) {
    var card = $('#ytl-meter-card'), box = $('#ytl-meters');
    if (!est || est.gross <= 0 || !est.limits.length) { card.hidden = true; return; }
    card.hidden = false;
    box.innerHTML = est.limits.map(function (l) {
      var p = l.pct;
      return '<div class="meter">' +
        '<div class="meter__top"><span class="meter__label">' + l.label + '</span>' +
        '<span class="meter__val">' + C.comma(l.used) + ' / ' + C.comma(l.limit) + '원 · ' + p + '%</span></div>' +
        '<div class="meter__track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + p + '" aria-label="' + l.label + ' ' + p + '%">' +
        '<span class="meter__fill' + (p >= 100 ? ' is-full' : '') + '" style="width:' + p + '%"></span></div>' +
        '<p class="meter__hint">' + l.hint + '</p>' +
        '</div>';
    }).join('');
  }

  /* ---------- 렌더: 12월 팁 ---------- */
  function renderTips(est) {
    var card = $('#ytl-tip-card'), box = $('#ytl-tips');
    if (!est || est.gross <= 0 || !est.tips.length) { card.hidden = true; return; }
    card.hidden = false;
    var shown = est.tips.slice(0, 6);
    var rest = est.tips.slice(6);
    var render = function (t, i) {
      return '<li class="tip' + (i === 0 ? ' is-top' : '') + '">' +
        '<div class="tip__head"><p class="tip__title">' + t.title + '</p>' +
        (t.gain > 0 ? '<span class="tip__gain">약 ' + C.comma(t.gain) + '원 절세</span>' : '') +
        '</div><p class="tip__body">' + t.body + '</p></li>';
    };
    var html = shown.map(render).join('');
    if (rest.length) {
      html += '<li><details class="bd" style="margin-top:2px;border-top:0;padding-top:0"><summary>팁 ' + rest.length + '개 더 보기</summary>' +
        '<ul class="tips" style="margin-top:10px">' + rest.map(render).join('') + '</ul></details></li>';
    }
    box.innerHTML = html;
  }

  /* ---------- 월세 공제율 표시 ---------- */
  function renderRentRate(gross) {
    var el = document.getElementById('rent-rate');
    if (!el) return;
    if (gross <= 0) el.value = '총급여로 자동';
    else if (gross <= C.RULES.rent.grossLow) el.value = '17% (총급여 5,500만 이하)';
    else if (gross <= C.RULES.rent.grossLimit) el.value = '15% (총급여 8,000만 이하)';
    else el.value = '대상 아님 (총급여 8,000만 초과)';
  }

  /* ---------- 전체 계산 ---------- */
  function calc() {
    var input = readInput();
    renderRentRate(input.gross);
    var famWarn = document.getElementById('family-warn');
    if (famWarn) famWarn.hidden = !(input.children > input.dependents - 1);
    if (input.gross <= 0) { renderEmpty(); return; }
    var est = C.estimate(input);
    renderResult(est);
    renderMeters(est);
    renderTips(est);
  }

  /* ---------- 요약 복사 ---------- */
  function summaryText() {
    if (!last) return '';
    var e = last;
    var lines = [];
    lines.push('[연말정산 미리계산소 · 2026년 귀속]');
    lines.push('총급여 ' + money(e.gross) + ' / 부양가족 ' + e.personal.count + '명');
    lines.push('예상 결정세액 ' + money(e.determined) + ' (지방소득세 포함 ' + money(e.totalTax) + ')');
    if (e.prepaid > 0) {
      lines.push(e.diffWithLocal >= 0
        ? '예상 환급 ' + money(e.diffWithLocal)
        : '예상 추가납부 ' + money(-e.diffWithLocal));
    }
    lines.push('');
    lines.push('· 소득공제 ' + money(e.deductions.total) + ' → 과세표준 ' + money(e.taxBase));
    lines.push('· 세액공제 ' + money(e.credits.capped));
    var top = e.tips.filter(function (t) { return t.gain > 0; }).slice(0, 3);
    if (top.length) {
      lines.push('');
      lines.push('12월에 챙길 것');
      top.forEach(function (t) { lines.push('- ' + t.title + ' (약 ' + money(t.gain) + ' 절세)'); });
    }
    lines.push('');
    lines.push('참고용 추정치 · https://ydnhayla.github.io/year-end-tax-lab/');
    return lines.join('\n');
  }

  /* ---------- 예시 ---------- */
  var EXAMPLE = {
    gross: 55000000, prepaid: 3500000, dependents: 3, children: 1, children9: 1,
    seniors: 0, disabled: 0,
    'card-credit': 14000000, 'card-debit': 4000000, 'card-market': 1000000,
    'card-transit': 900000, 'card-culture': 300000,
    'rent-amount': 4000000, 'pen-savings': 3000000, 'pen-irp': 1200000,
    'insure-amount': 900000, 'med-total': 1200000, 'med-nolimit': 400000,
    'edu-pre': 2500000, 'edu-college': 0, 'edu-self': 0, 'donation': 300000
  };

  function fillExample() {
    Object.keys(EXAMPLE).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (id === 'gross' || id === 'prepaid' || MONEY_IDS.indexOf(id) >= 0) {
        el.value = C.comma(EXAMPLE[id]);
      } else {
        el.value = String(EXAMPLE[id]);
      }
    });
    document.getElementById('ins-auto').checked = true;
    document.getElementById('ins-manual-wrap').hidden = true;
    document.getElementById('rent-eligible').checked = true;
    document.getElementById('familyType').value = 'none';
    calc();
    toast('총급여 5,500만원·자녀 1명 예시를 채웠습니다.');
  }

  function resetAll() {
    MONEY_IDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = '';
    });
    ['dependents'].forEach(function (id) { document.getElementById(id).value = '1'; });
    ['children', 'children9', 'seniors', 'disabled'].forEach(function (id) { document.getElementById(id).value = '0'; });
    document.getElementById('familyType').value = 'none';
    document.getElementById('ins-auto').checked = true;
    document.getElementById('ins-manual-wrap').hidden = true;
    document.getElementById('rent-eligible').checked = true;
    calc();
    toast('입력값을 지웠습니다.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- 초기화 ---------- */
  function init() {
    MONEY_IDS.forEach(function (id) { bindMoney(document.getElementById(id)); });

    $$('input, select').forEach(function (el) {
      if (el.type === 'text' && el.classList.contains('money')) return;
      el.addEventListener('input', calc);
      el.addEventListener('change', calc);
    });

    var auto = document.getElementById('ins-auto');
    if (auto) {
      auto.addEventListener('change', function () {
        document.getElementById('ins-manual-wrap').hidden = auto.checked;
        calc();
      });
    }

    var btnExample = document.getElementById('btn-example');
    if (btnExample) btnExample.addEventListener('click', fillExample);
    var btnReset = document.getElementById('btn-reset');
    if (btnReset) btnReset.addEventListener('click', resetAll);
    var btnJump = document.getElementById('btn-jump');
    if (btnJump) btnJump.addEventListener('click', function () {
      var box = document.getElementById('ytl-result');
      if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      var g = document.getElementById('gross');
      if (g && !g.value) toast('총급여를 입력하면 결과가 바로 계산됩니다.');
    });
    var btnCopy = document.getElementById('btn-copy');
    if (btnCopy) btnCopy.addEventListener('click', function () {
      var text = summaryText();
      if (!text) { toast('먼저 총급여를 입력해 주세요.'); return; }
      copyText(text);
    });
    var btnPrint = document.getElementById('btn-print');
    if (btnPrint) btnPrint.addEventListener('click', function () { window.print(); });

    calc();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
