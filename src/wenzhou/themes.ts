// All skin colors live here. Future skins can supply the same token contract.
export const themes = {
  paper: { name: '纸白', note: '温润纸张', colors: ['#f4f2ec','#faf9f5','#ffffff','#ffffff','#20363a','#66777b','#34766f','#dcebe7','#dce0d9','#a34e4e','#f4dddd','#ffffff'] },
  pure: { name: '极简白', note: '清爽中性', colors: ['#ffffff','#f7f7f8','#ffffff','#ffffff','#202123','#6b6d72','#18775c','#e5f2eb','#e2e3e5','#b34242','#fbe5e5','#ffffff'] },
  graphite: { name: '石墨黑', note: '沉静深灰', colors: ['#212121','#171717','#262626','#303030','#ececec','#ababab','#91d9ba','#314b40','#424242','#f2a7a7','#563737','#14291f'] },
  night: { name: '墨夜', note: '深海青灰', colors: ['#18232b','#1d2b33','#22323b','#243740','#e2e8e6','#a4b9b9','#76bcb0','#304e4b','#3b4c53','#e4a29f','#563b3d','#142b27'] },
  sage: { name: '护眼', note: '柔和草绿', colors: ['#e6ecdf','#edf1e7','#f6f8ef','#f8faf3','#304237','#5e735f','#426f56','#d5e4d0','#c5d2bf','#9c4545','#f1dada','#ffffff'] },
  sand: { name: '暖砂', note: '黄昏书房', colors: ['#ede5d8','#f6efe4','#fff9ef','#fffaf3','#493b2e','#7e6e5d','#98643a','#eadac4','#d9cdbd','#a04640','#f3d8d2','#ffffff'] },
  mist: { name: '雾蓝', note: '清透蓝灰', colors: ['#eaf0f7','#f2f6fb','#ffffff','#ffffff','#263c53','#60778c','#3e6d9a','#dce8f6','#cedae7','#a4454c','#f4dce0','#ffffff'] },
  plum: { name: '暮紫', note: '低光阅读', colors: ['#24212b','#2c2835','#302b3b','#383242','#ede6f5','#b5a8c4','#c8afea','#493c5d','#504659','#efa7b5','#573842','#2d2140'] },
} as const
export const colorTokens = ['bg','panel','paper','input','ink','muted','accent','selection','line','danger','removed','on-accent'] as const
export function themeVariables(key: keyof typeof themes): Record<string, string> {
  return Object.fromEntries(colorTokens.map((name, i) => ['--' + name, themes[key].colors[i]]))
}
