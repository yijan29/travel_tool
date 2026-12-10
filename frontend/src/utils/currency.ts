/** 常見幣別的中文名稱，畫面上「≈ 12,000 韓元」這類換算用；不認得的就顯示代碼 */
const CURRENCY_NAMES: Record<string, string> = {
  TWD: '台幣',
  KRW: '韓元',
  JPY: '日圓',
  USD: '美元',
  EUR: '歐元',
  GBP: '英鎊',
  AUD: '澳幣',
  HKD: '港幣',
  SGD: '新幣',
  MYR: '馬幣',
  THB: '泰銖',
  VND: '越南盾',
  CNY: '人民幣',
};

export function currencyName(code: string): string {
  return CURRENCY_NAMES[code] ?? code;
}

