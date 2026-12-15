/** Les graduations sont décoratives. Elles ne représentent ni quota ni coût de consultation. */
export function OracleSky({ compact=false, title, caption }: { compact?: boolean; title:string; caption:string }) {
  return <div className={'oracle-sky'+(compact?' oracle-sky-small':'')}>
    <div className="oracle-heavens" aria-hidden="true">
      <svg viewBox="-200 -200 400 400" fill="none" stroke="currentColor">
        <circle r="175" strokeWidth=".65"/>
        <circle r="182" strokeWidth=".5"/>
        <g className="oracle-orbit">
          <circle r="179" pathLength="144" strokeDasharray=".09 .91" strokeWidth="4"/>
          <circle r="179" pathLength="24" strokeDasharray=".027 .973" strokeWidth="11"/>
          {[0,1,2,3,4,5,6,7].map(i=><path key={i} transform={'rotate('+45*i+')'} fill="currentColor" d="M0 -196 Q1 -181 9 -179 Q1 -177 0 -162 Q-1 -177 -9 -179 Q-1 -181 0 -196Z"/>)}
        </g>
      </svg>
    </div>
    <div className="oracle-legend"><span>{caption}</span><strong>{title}</strong></div>
  </div>
}
