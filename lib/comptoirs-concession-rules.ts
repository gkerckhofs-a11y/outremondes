export function harvestSplit(gross:number,percent:number){
 if(!Number.isInteger(gross)||gross<1||gross>10||!Number.isInteger(percent)||percent<0||percent>99)throw Error('Quote-part de récolte invalide.')
 const levy=Math.floor(gross*percent/100)
 return {levy,net:gross-levy}
}
