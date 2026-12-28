/** 一起結算的一組（情侶、家人）；rep 空字串＝自動由差額最大的人收付 */
export interface SettleGroup {
  members: string[];
  rep: string;
}

/** routes：誰 → 只跟誰結算。存的是對象不是金額，之後記帳會自動重算 */
export interface SettleRules {
  groups: SettleGroup[];
  routes: Record<string, string>;
}

export const NO_SETTLE_RULES: SettleRules = { groups: [], routes: {} };

/** 同一組的人回傳同一個代號，用來比較是不是同一個結算單位 */
export function unitKey(groups: SettleGroup[], name: string): string {
  const g = groups.find((x) => x.members.includes(name));
  return g ? [...g.members].sort().join(',') : name;
}

/**
 * 整理成一定能算的規則：一人只在一組、每組至少兩人、
 * 指定的對象要存在而且自己沒有再指定別人（不會繞圈）。不合的就回到自動。
 */
export function cleanSettleRules(rules: SettleRules, members: string[]): SettleRules {
  const used = new Set<string>();
  const groups: SettleGroup[] = [];
  rules.groups.forEach((g) => {
    const people = members.filter((m) => g.members.includes(m) && !used.has(m));
    if (people.length < 2) return;
    people.forEach((m) => used.add(m));
    groups.push({ members: people, rep: people.includes(g.rep) ? g.rep : '' });
  });

  const routes: Record<string, string> = {};
  const sources = new Set<string>();
  const targets = new Set<string>();
  Object.entries(rules.routes).forEach(([from, to]) => {
    if (!members.includes(from) || !members.includes(to)) return;
    const f = unitKey(groups, from);
    const t = unitKey(groups, to);
    if (f === t || sources.has(f) || targets.has(f) || sources.has(t)) return;
    sources.add(f);
    targets.add(t);
    routes[from] = to;
  });
  return { groups, routes };
}

export function parseSettleRules(raw: string | undefined, members: string[]): SettleRules {
  if (!raw) return NO_SETTLE_RULES;
  try {
    const json = JSON.parse(raw) as {
      groups?: { members?: unknown; rep?: unknown }[];
      routes?: Record<string, unknown>;
    } | null;
    const groups = (Array.isArray(json?.groups) ? json.groups : []).map((g) => ({
      members: Array.isArray(g?.members) ? g.members.map(String) : [],
      rep: String(g?.rep ?? ''),
    }));
    const routes = Object.fromEntries(
      Object.entries(json?.routes ?? {}).map(([k, v]) => [k, String(v)])
    );
    return cleanSettleRules({ groups, routes }, members);
  } catch {
    return NO_SETTLE_RULES;
  }
}

/** 沒有任何規則時存空字串 */
export function serializeSettleRules(rules: SettleRules): string {
  if (rules.groups.length === 0 && Object.keys(rules.routes).length === 0) return '';
  return JSON.stringify(rules);
}

export function renameInSettleRules(
  raw: string | undefined,
  members: string[],
  oldName: string,
  newName: string
): string {
  const rules = parseSettleRules(raw, members);
  const swap = (n: string) => (n === oldName ? newName : n);
  return serializeSettleRules({
    groups: rules.groups.map((g) => ({ members: g.members.map(swap), rep: swap(g.rep) })),
    routes: Object.fromEntries(Object.entries(rules.routes).map(([k, v]) => [swap(k), swap(v)])),
  });
}

/** 換成新的分組；成員有變動的單位，原本的指定對象恢復自動 */
export function withGroups(
  rules: SettleRules,
  groups: SettleGroup[],
  members: string[]
): SettleRules {
  const same = (n: string) => unitKey(rules.groups, n) === unitKey(groups, n);
  const routes = Object.fromEntries(
    Object.entries(rules.routes).filter(([from, to]) => same(from) && same(to))
  );
  return cleanSettleRules({ groups, routes }, members);
}

/** 設定 who 這個單位只跟 target 結算；target 是 null 就恢復自動 */
export function withRoute(rules: SettleRules, who: string, target: string | null): SettleRules {
  const key = unitKey(rules.groups, who);
  const routes = Object.fromEntries(
    Object.entries(rules.routes).filter(([from]) => unitKey(rules.groups, from) !== key)
  );
  if (target) routes[who] = target;
  return { groups: rules.groups, routes };
}
