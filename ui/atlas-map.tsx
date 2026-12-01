import { catalogue } from '../lib/catalogue'
const points: Record<string, [number, number]> = {
  Meros: [20, 35],
  Veyr: [30, 75],
  Halys: [48, 20],
  Astréa: [70, 65],
  Kareth: [62, 43],
  Orvane: [84, 35],
  Solance: [45, 56],
  Teras: [9, 64],
  Neris: [92, 14],
}
export function AtlasMap() {
  const segments = catalogue.systems.flatMap((s) =>
    s.links.filter((t) => s.name < t).map((t) => ({ from: s.name, to: t })),
  )
  return (
    <figure className="atlas-map">
      <svg
        viewBox="0 0 700 320"
        aria-label="Réseau des neuf systèmes de l’Imperium, également détaillé dans la liste qui suit."
        role="img"
      >
        {segments.map(({ from, to }) => (
          <line
            key={from + to}
            x1={points[from][0] * 7}
            y1={points[from][1] * 3.2}
            x2={points[to][0] * 7}
            y2={points[to][1] * 3.2}
            stroke="#a68f64"
            strokeWidth="1.6"
          />
        ))}
        {catalogue.systems.map((s) => (
          <a
            href={'/atlas/systemes/' + s.id}
            key={s.id}
            aria-label={'Explorer le système de ' + s.name}
          >
            <circle
              cx={points[s.name][0] * 7}
              cy={points[s.name][1] * 3.2}
              r="8"
              fill="#c5ab79"
              stroke="#17232f"
              strokeWidth="3"
            />
            <text
              x={points[s.name][0] * 7}
              y={points[s.name][1] * 3.2 + 25}
              fill="#f3ede0"
              textAnchor="middle"
              fontSize="17"
            >
              {s.name}
            </text>
          </a>
        ))}
      </svg>
      <figcaption>
        Réseau des Portes du Ciel connues · Les distances ne sont pas à l’échelle.
      </figcaption>
    </figure>
  )
}
