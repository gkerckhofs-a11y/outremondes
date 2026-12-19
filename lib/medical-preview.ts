export const risk=[0,2,5,10,15,25] as const
export const alerts=['Situation normale','Cas isolé','Foyer local','Épidémie déclarée','Crise sanitaire','Crise impériale'] as const
export function preview(active:number,cases:number,level:number,imperial:boolean){
  if(![active,cases,level].every(Number.isSafeInteger)||active<1||cases<0||cases>active||level<1||level>6)return null
  const share=cases/active
  const index=cases===0?0:cases===1?1:cases>=5&&share>=0.25?(imperial?5:4):cases>=3&&share>=0.1?3:2
  return {alert:alerts[index],risk:risk[level-1],review:index>=4}
}
