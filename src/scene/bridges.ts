import type {Course} from '../course.ts'

export function spans(c:Course){
  const split=(c.track.water||[]).map(([a,b])=>[a,b] as [number,number])
  const merged:[number,number][]=[]
  for(const [a,b] of split){
    const prev=merged.at(-1)
    if(prev&&a-prev[1]<112)prev[1]=b
    else merged.push([a,b])
  }
  return merged.map(([a,b])=>{
    const length=b-a,mid=(a+b)/2
    // 실제 서울 2호선 잠실철교·당산철교는 상부 트러스가 없는 탁 트인 오픈형 교량
    const truss=c.line.code==='T'&&length>490
    const size=c.line.code==='L2'?length:truss?1236:length+.24*Math.min(170,length)
    return {a:mid-size/2,b:mid+size/2,mid,truss}
  })
}
export const onTruss=(c:Course,d:number)=>spans(c).some(s=>s.truss&&s.a<d&&s.b>d)
