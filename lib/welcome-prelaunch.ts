const paragraphs = [
  "Bienvenue parmi les premiers habitants d'Outreciel",
  "Après de nombreux mois de réflexion et de création, je suis particulièrement heureux de vous ouvrir les portes d'Outreciel.",
  "Vous faites partie des premières personnes invitées à découvrir cet univers de jeu de rôle grandeur nature persistant, dans lequel les ambitions, les alliances, les découvertes et les décisions de chacun contribueront à écrire une histoire commune.",
  "Nous entrons aujourd'hui dans une période de prélancement.",
  "Vous pouvez commencer à créer votre personnage, rejoindre une Maison existante ou fonder la vôtre, recruter vos compagnons, exercer votre métier, voyager, explorer les mondes connus et commencer à tisser vos premières relations diplomatiques.",
  "Vous pouvez également inviter des personnes de votre entourage avec lesquelles vous souhaiteriez partager cette aventure.",
  "Je vous demande simplement de conserver, pour le moment, une certaine discrétion autour du projet. Évitons encore les publications sur les réseaux sociaux, les annonces dans les communautés de jeu de rôle et les partages à grande échelle.",
  "J'aimerais laisser à Outreciel le temps de grandir progressivement, de trouver son équilibre et de bénéficier de vos premiers retours avant son lancement officiel.",
  "La plateforme est encore en développement. Certaines fonctionnalités pourront évoluer, des imperfections subsistent certainement et des ajustements seront nécessaires. N'hésitez surtout pas à me faire part de vos difficultés, de vos incompréhensions et de vos suggestions.",
  "Votre regard de joueur sera précieux.",
  "Outreciel est un projet bénévole et ambitieux, qui prendra véritablement vie grâce à celles et ceux qui choisiront de l'habiter.",
  "Vous avez aujourd'hui le privilège de participer aux premières pages de son histoire.",
  "À vous de décider ce que les générations futures retiendront de vos noms.",
  "Bienvenue dans l'Imperium.",
  "Guillaume",
]
export function welcomeMail(link:string) {
  const title=paragraphs[0]
  const label='Confirmer mon adresse électronique'
  const url=link.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
  const html=`<div lang="fr" style="background:#101d31;padding:18px"><div style="max-width:580px;margin:auto;background:#fffaf0;color:#18263c;padding:24px;font:17px/1.55 Georgia,serif"><h1 style="font-size:26px">${title}</h1>
    <a style="display:inline-block;background:#153052;color:white;padding:12px 18px;border:1px solid #b78d49" href="${url}">${label}</a><p style="font-size:14px">Lien personnel valable 24 heures.</p>
    ${paragraphs.slice(1).map((p,i)=>'<p>'+([4,12].includes(i)?'<strong>'+p+'</strong>':p)+'</p>').join('')}</div></div>`
  return {html,text:label+' (lien personnel valable 24 heures)\n'+link+'\n\n'+paragraphs.join('\n\n')}
}
