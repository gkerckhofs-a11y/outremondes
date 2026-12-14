'use client'

import { useState, type ReactNode } from 'react'

const marks = Array.from({ length: 4 }, (_, i) => i)

/** The dial observes the length of each entry. Only the server can test a concordance. */
export function Astrolabe({
  image,
  confirmed,
  children,
}: {
  image: string
  confirmed: boolean
  children: ReactNode
}) {
  const [lengths, setLengths] = useState([0, 0, 0, 0])

  return (
    <section
      className="astrolabe-room"
      aria-labelledby="astrolabe-title"
      onInput={event => {
        const input = event.target
        if (!(input instanceof HTMLInputElement) || !input.form) return
        setLengths(Array.from(input.form.querySelectorAll<HTMLInputElement>('.secrets-coordinates input'), el => el.value.length))
      }}
    >
      <div className={'astrolabe-face' + (confirmed ? ' astrolabe-confirmed' : '')} aria-hidden="true">
        <img src={image} alt="" width={1280} height={720} fetchPriority="high" decoding="async" />
        <svg className="astrolabe-dial" viewBox="-200 -200 400 400" fill="none" stroke="currentColor">
          <circle r="178" strokeWidth=".55" />
          <circle r="184" strokeWidth=".4" />
          <circle r="180" pathLength="180" strokeWidth="4" strokeDasharray=".09 .91" />
          <circle r="182" pathLength="36" strokeWidth="8" strokeDasharray=".038 .962" />
          {marks.map(i => (
            <g key={i} transform={'rotate(' + i * 90 + ')'}>
              <path d="M-7 -189 Q0 -189 0 -198 Q0 -189 7 -189 Q0 -189 0 -180 Q0 -189 -7 -189Z" fill="currentColor" />
              <path d="M14 -169 A170 170 0 0 1 169 -14" strokeWidth=".75" />
              <g className="astrolabe-index" style={{transform: 'rotate(' + (8 + 74 * lengths[i] / (i === 3 ? 2 : 4)) + 'deg)'}}>
                <circle cy="-170" r="4" fill="#121e30" strokeWidth=".8" />
                <circle cy="-170" r="2" fill="currentColor" stroke="none" />
              </g>
            </g>
          ))}
        </svg>
        <span className="astrolabe-light" />
      </div>
      <div className="astrolabe-desk">{children}</div>
    </section>
  )
}
