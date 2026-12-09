// 2026년 귀속 근로소득 연말정산 모의 계산 (근로소득만 있는 거주자 기준)
// 금액 단위는 모두 원이다.

const TAX_BRACKETS = [
  [14e6, 0.06, 0],
  [50e6, 0.15, 1.26e6],
  [88e6, 0.24, 5.76e6],
  [150e6, 0.35, 15.44e6],
  [300e6, 0.38, 19.94e6],
  [500e6, 0.40, 25.94e6],
  [1e9, 0.42, 35.94e6],
  [Infinity, 0.45, 65.94e6],
];

function earnedIncomeDeduction(g) {
  if (g <= 5e6) return g * 0.7;
  if (g <= 15e6) return 3.5e6 + (g - 5e6) * 0.4;
  if (g <= 45e6) return 7.5e6 + (g - 15e6) * 0.15;
  if (g <= 1e8) return 12e6 + (g - 45e6) * 0.05;
  return Math.min(14.75e6 + (g - 1e8) * 0.02, 20e6);
}

function computedTax(base) {
  for (const [upto, rate, minus] of TAX_BRACKETS) {
    if (base <= upto) return Math.max(0, Math.floor(base * rate - minus));
  }
}

function earnedIncomeCredit(tax, g) {
  const c = tax <= 1.3e6 ? tax * 0.55 : 715000 + (tax - 1.3e6) * 0.3;
  let limit;
  if (g <= 33e6) limit = 740000;
  else if (g <= 70e6) limit = Math.max(740000 - (g - 33e6) * 0.008, 660000);
  else if (g <= 120e6) limit = Math.max(660000 - (g - 70e6) * 0.5, 500000);
  else limit = Math.max(500000 - (g - 120e6) * 0.5, 200000);
  return Math.floor(Math.min(c, limit));
}

// 4대보험 근로자 부담분 추정 (2026년 요율)
function estimateInsurance(g) {
  const monthly = g / 12;
  const pensionBase = Math.min(Math.max(monthly, 400000), 6370000);
  return {
    pension: Math.round(pensionBase * 0.0475 * 12),
    health: Math.round(g * 0.03595 + g * 0.004724),
    employment: Math.round(g * 0.009),
  };
}

function cardDeduction(i) {
  const g = i.gross;
  const low = g <= 70e6;
  let credit = i.credit, debit = i.debit, culture = low ? i.culture : 0;
  if (!low) credit += i.culture;
  const market = i.market, transit = i.transit;
  const total = credit * 0.15 + debit * 0.3 + culture * 0.3 + market * 0.4 + transit * 0.4;
  const min = g * 0.25;
  let excl;
  if (min <= credit) excl = min * 0.15;
  else if (min <= credit + debit + culture) excl = credit * 0.15 + (min - credit) * 0.3;
  else if (min <= credit + debit + culture + market + transit)
    excl = credit * 0.15 + (debit + culture) * 0.3 + (min - credit - debit - culture) * 0.4;
  else excl = total;
  const avail = Math.max(0, total - excl);
  const kids = Math.min(i.kids20, 2);
  const baseLimit = low ? 3e6 + kids * 0.5e6 : 2.5e6 + kids * 0.25e6;
  const base = Math.min(avail, baseLimit);
  const extraPool = culture * 0.3 + market * 0.4 + transit * 0.4;
  const extra = Math.min(avail - base, extraPool, low ? 3e6 : 2e6);
  return {
    deduction: Math.floor(base + extra),
    spent: credit + debit + culture + market + transit,
    threshold: min,
  };
}

function medicalCredit(i) {
  const gap = i.medOther - i.gross * 0.03;
  let target;
  if (gap >= 0) target = Math.min(gap, 7e6) + i.medSelf;
  else target = Math.max(0, i.medSelf + gap);
  return target * 0.15;
}

function educationCredit(i) {
  const k12 = Math.min(i.eduKids, 3e6 * i.eduKidsN);
  const univ = Math.min(i.eduUniv, 9e6 * i.eduUnivN);
  return (i.eduSelf + k12 + univ) * 0.15;
}

function donationCredit(d) {
  return d <= 1e7 ? d * 0.15 : 1.5e6 + (d - 1e7) * 0.3;
}

function hometownCredit(h) {
  h = Math.min(h, 2e7);
  return Math.min(h, 1e5) * 100 / 110
    + Math.max(0, Math.min(h, 2e5) - 1e5) * 0.4
    + Math.max(0, h - 2e5) * 0.15;
}

function childCredit(n) {
  if (n <= 0) return 0;
  if (n === 1) return 250000;
  return 550000 + (n - 2) * 400000;
}

const BIRTH_CREDIT = [0, 300000, 500000, 700000];

function calc(i) {
  const g = i.gross;
  const earnedDed = Math.floor(earnedIncomeDeduction(g));
  const earnedIncome = g - earnedDed;
  const personal = 1.5e6 * Math.max(1, i.people) + 1e6 * i.elderly + 2e6 * i.disabled;
  const card = cardDeduction(i);
  const subscription = g <= 70e6 ? Math.min(i.subscription, 3e6) * 0.4 : 0;
  const otherDed = Math.min(card.deduction + subscription, 25e6);
  const specialIncomeDed = i.health + i.employment;

  const common = {
    earned: 0,
    child: childCredit(i.kids9) + BIRTH_CREDIT[i.birthOrder],
    pension: Math.min(Math.min(i.pensionSaving, 6e6) + i.irp, 9e6) * (g <= 55e6 ? 0.15 : 0.12),
    marriage: i.marriage ? 500000 : 0,
    hometown: hometownCredit(i.hometown),
  };

  function scenario(itemized) {
    const base = Math.max(0, earnedIncome - personal - i.pension - otherDed - (itemized ? specialIncomeDed : 0));
    const tax = computedTax(base);
    const credits = { ...common, earned: earnedIncomeCredit(tax, g) };
    if (itemized) {
      credits.insurance = Math.min(i.insurance, 1e6) * 0.12;
      credits.medical = medicalCredit(i);
      credits.education = educationCredit(i);
      credits.donation = donationCredit(i.donation);
      credits.rent = g <= 80e6 ? Math.min(i.rent, 10e6) * (g <= 55e6 ? 0.17 : 0.15) : 0;
    } else {
      credits.standard = 130000;
    }
    for (const k in credits) credits[k] = Math.floor(credits[k]);
    const creditSum = Object.values(credits).reduce((a, b) => a + b, 0);
    const finalTax = Math.max(0, tax - creditSum);
    return { itemized, base, tax, credits, creditSum, finalTax };
  }

  const a = scenario(true), b = scenario(false);
  const best = b.finalTax < a.finalTax ? b : a;
  const localTax = Math.floor(best.finalTax * 0.1);
  const result = {
    earnedDed, earnedIncome, personal, card, subscription, otherDed, specialIncomeDed,
    ...best,
    localTax,
    totalTax: best.finalTax + localTax,
  };
  if (i.prepaid > 0) {
    const paid = i.prepaid + Math.floor(i.prepaid * 0.1);
    result.paid = paid;
    result.refund = paid - result.totalTax;
  }
  return result;
}

// 남은 기간에 해 볼 만한 것: 입력을 바꿔 다시 계산한 차이
function whatIfs(i) {
  const now = calc(i).totalTax;
  const list = [];
  const diff = (label, patch) => {
    const saved = now - calc({ ...i, ...patch }).totalTax;
    if (saved > 0) list.push({ label, saved });
  };
  const pensionRoom = 9e6 - Math.min(Math.min(i.pensionSaving, 6e6) + i.irp, 9e6);
  if (pensionRoom > 0) {
    diff(`연금저축·IRP에 ${Math.round(pensionRoom / 1e4).toLocaleString()}만 원을 더 넣어 한도를 채우면`, { irp: i.irp + pensionRoom });
  }
  if (i.credit >= 1e6) {
    diff('신용카드로 쓸 100만 원을 체크카드로 결제하면', { credit: i.credit - 1e6, debit: i.debit + 1e6 });
  }
  if (i.hometown < 2e5) {
    diff(`고향사랑기부금을 20만 원까지 채우면(${Math.round((2e5 - i.hometown) / 1e4)}만 원 추가)`, { hometown: 2e5 });
  }
  return list;
}

if (typeof module !== 'undefined') module.exports = { calc, whatIfs, estimateInsurance };
