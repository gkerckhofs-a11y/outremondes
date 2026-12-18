const marks:Record<string,string>={
  "veuves": "Crâne voilé",
  "soleil": "Soleil à tête de mort",
  "chiens": "Molosse aux crocs sanglants",
  "porte": "Sablier et sabres croisés",
  "main": "Masque transpercé",
  "naufrages": "Ancre à la chaîne brisée",
  "cendres": "Main de squelette dans les flammes",
  "loups": "Loup au croissant rouge",
  "lys": "Lys fendu",
  "nacre": "Pieuvre à la perle",
  "sentinelles": "Casque et lames rouges",
  "pacte": "Maillons rompus"
}

export function Flagship({id,ship}:{id:string;ship:string}){
  return <figure style={{margin:'1rem auto',width:'100%',maxWidth:960}}>
    <img src={'/art/course/flotte/'+id+'.webp'} alt={ship+' · '+marks[id]} loading="lazy"
      style={{width:'100%',display:'block',borderRadius:8,border:'1px solid #b48b51',boxSizing:'border-box'}}/>
    <figcaption style={{textAlign:'center'}}><em>{ship}</em> · {marks[id]}</figcaption>
  </figure>
}
