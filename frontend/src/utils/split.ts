import type { ExpenseItem } from '../types/travel';
import { NO_SETTLE_RULES, type SettleRules } from './settleRules';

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

/** 結算單位：一起結算的一組，或自己結算的一個人 */
export interface SettleUnit {
  /** 代表收付的人；單人就是本人 */
  rep: string;
  members: PersonBalance[];
  net: number;
  /** 組內誰給誰：代表對外收付之後，組裡的人互相補齊；單人沒有 */
  inner: Transfer[];
}

export interface Transfer {
  /** 付款單位的代表 */
  from: string;
  /** 收款單位的代表 */
  to: string;
  amount: number;
  /** 這筆是因為誰（單位代表）指定了對象；自動安排的沒有 */
  routedBy?: string;
  /** 收款人之後還要轉給這些人；只有單一來源時 amount 才有意義 */
  forward?: { to: string[]; amount: number | null };
}

export interface Settlement {
  balances: PersonBalance[];
  units: SettleUnit[];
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
 * 產生轉帳清單。旅伴名單以外但出現在記帳裡的名字也會列入。
 * rules：同一組的人先互相抵掉再當一個單位算；指定了對象的單位，整筆只跟那個對象結算。
 */
export function computeSettlement(
  expenses: ExpenseItem[],
  members: string[],
  rules: SettleRules = NO_SETTLE_RULES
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

  const units = buildUnits(balances, rules);
  const unitOf = (name: string) => units.find((u) => u.members.some((m) => m.name === name));

  // 以「分」為單位運算避免浮點誤差，最後換回元；不到 1 元的零頭不用轉
  const cents = new Map(
    units.map((u) => [u.rep, Math.round(u.net) === 0 ? 0 : Math.sign(u.net) * Math.round(Math.abs(u.net) * 100)])
  );

  // 先處理指定對象：整筆轉給對象（或由對象付給他），差額併到對象身上
  const routed: Transfer[] = [];
  Object.entries(rules.routes).forEach(([who, target]) => {
    const unit = unitOf(who);
    const hub = unitOf(target);
    if (!unit || !hub || unit === hub) return;
    const c = cents.get(unit.rep) ?? 0;
    cents.set(unit.rep, 0);
    if (Math.abs(c) < 100) return;
    cents.set(hub.rep, (cents.get(hub.rep) ?? 0) + c);
    routed.push({
      from: c < 0 ? unit.rep : hub.rep,
      to: c < 0 ? hub.rep : unit.rep,
      amount: Math.abs(c) / 100,
      routedBy: unit.rep,
    });
  });

  // 剩下的自動安排
  const auto = settleCents(units.map((u) => ({ name: u.rep, cents: cents.get(u.rep) ?? 0 })));

  // 對象收了指定的錢還要再轉出去：標清楚多收的是要給誰的
  const transfers = [...routed, ...auto];
  routed.forEach((t) => {
    if (t.routedBy !== t.from) return;
    const out = transfers.filter((o) => o.from === t.to);
    const ownDebt = Math.max(0, -(unitOf(t.to)?.net ?? 0));
    const passed = out.reduce((sum, o) => sum + o.amount, 0) - ownDebt;
    if (out.length === 0 || Math.round(passed) <= 0) return;
    const incoming = transfers.filter((o) => o.to === t.to).length;
    t.forward = { to: out.map((o) => o.to), amount: incoming === 1 ? passed : null };
  });

  return { balances, units, transfers, splitTotal, unassignedCount };
}

/** 欠最多的人先付給要收最多的人，直到兩邊都清掉；cents 正數要收、負數要付 */
function settleCents(people: { name: string; cents: number }[]): Transfer[] {
  const debtors = people
    .filter((p) => p.cents < 0)
    .map((p) => ({ name: p.name, cents: -p.cents }))
    .sort((a, b) => b.cents - a.cents);
  const creditors = people
    .filter((p) => p.cents > 0)
    .map((p) => ({ ...p }))
    .sort((a, b) => b.cents - a.cents);

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].cents, creditors[j].cents);
    if (pay >= 100) {
      transfers.push({ from: debtors[i].name, to: creditors[j].name, amount: pay / 100 });
    }
    debtors[i].cents -= pay;
    creditors[j].cents -= pay;
    if (debtors[i].cents < 100) i += 1;
    if (creditors[j].cents < 100) j += 1;
  }
  return transfers;
}

/** 依分組把每個人併成結算單位；沒指定代表時，由組內差額最大的人收付 */
function buildUnits(balances: PersonBalance[], rules: SettleRules): SettleUnit[] {
  const units: SettleUnit[] = [];
  const done = new Set<string>();
  balances.forEach((p) => {
    if (done.has(p.name)) return;
    const group = rules.groups.find((g) => g.members.includes(p.name));
    const people = group ? balances.filter((b) => group.members.includes(b.name)) : [p];
    people.forEach((b) => done.add(b.name));
    const biggest = people.reduce((a, b) => (Math.abs(b.net) > Math.abs(a.net) ? b : a));
    const rep = group?.rep || biggest.name;
    const net = people.reduce((sum, b) => sum + b.net, 0);
    // 整組對外的錢都由代表收付，所以算組內時先從代表身上扣掉
    const inner = settleCents(
      people.map((b) => ({
        name: b.name,
        cents: Math.round((b.name === rep ? b.net - net : b.net) * 100),
      }))
    );
    units.push({ rep, members: people, net, inner });
  });
  return units;
}
