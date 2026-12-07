import type { ExpenseItem } from '../types/travel';

/** 名單在試算表裡以逗號字串儲存（例：「小明,小華」），也接受頓號分隔 */
export function parseNames(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  return String(raw)
    .split(/[,，、]/)
    .map((s) => s.trim())
    .filter((s) => {
      if (!s || seen.has(s)) return false;
      seen.add(s);
      return true;
    });
}

export function joinNames(names: string[]): string {
  return names.join(',');
}

export interface PersonBalance {
  name: string;
  /** 這個人實際墊付的台幣總額 */
  paid: number;
  /** 這個人應該分攤的台幣總額 */
  share: number;
  /** paid - share：正數代表要收回，負數代表要補給別人 */
  net: number;
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

export interface Settlement {
  balances: PersonBalance[];
  transfers: Transfer[];
  /** 有填付款人與分攤對象、計入分帳的台幣總額 */
  splitTotal: number;
  /** 沒填付款人或分攤對象、未計入分帳的筆數 */
  unassignedCount: number;
}

export function expenseTwd(exp: ExpenseItem): number {
  return exp.amount_local * exp.exchange_rate;
}

/**
 * 以台幣計算每人墊付、應分攤與淨額，並用「最大債務人付給最大債權人」的貪婪法
 * 產生最少筆數的轉帳清單。旅伴名單以外但出現在記帳裡的名字也會列入。
 */
export function computeSettlement(
  expenses: ExpenseItem[],
  members: string[]
): Settlement {
  const map = new Map<string, PersonBalance>();
  const get = (name: string) => {
    let p = map.get(name);
    if (!p) {
      p = { name, paid: 0, share: 0, net: 0 };
      map.set(name, p);
    }
    return p;
  };
  members.forEach(get);

  let splitTotal = 0;
  let unassignedCount = 0;

  expenses.forEach((exp) => {
    const payer = (exp.paid_by || '').trim();
    const splitWith = parseNames(exp.split_with);
    const twd = expenseTwd(exp);
    if (!payer || splitWith.length === 0 || !(twd > 0)) {
      unassignedCount += 1;
      return;
    }
    splitTotal += twd;
    get(payer).paid += twd;
    const each = twd / splitWith.length;
    splitWith.forEach((name) => {
      get(name).share += each;
    });
  });

  const balances = Array.from(map.values()).map((p) => ({
    ...p,
    net: p.paid - p.share,
  }));

  // 以「分」為單位運算避免浮點誤差，最後換回元
  const debtors = balances
    .filter((p) => Math.round(p.net) < 0)
    .map((p) => ({ name: p.name, cents: Math.round(-p.net * 100) }))
    .sort((a, b) => b.cents - a.cents);
  const creditors = balances
    .filter((p) => Math.round(p.net) > 0)
    .map((p) => ({ name: p.name, cents: Math.round(p.net * 100) }))
    .sort((a, b) => b.cents - a.cents);

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].cents, creditors[j].cents);
    if (pay >= 100) {
      transfers.push({
        from: debtors[i].name,
        to: creditors[j].name,
        amount: pay / 100,
      });
    }
    debtors[i].cents -= pay;
    creditors[j].cents -= pay;
    if (debtors[i].cents < 100) i += 1;
    if (creditors[j].cents < 100) j += 1;
  }

  return { balances, transfers, splitTotal, unassignedCount };
}
