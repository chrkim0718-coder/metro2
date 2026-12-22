/**
 * Metres. Pitch is the nominal space per car, width the bodyshell (excluding
 * marker lights), height the roof (excluding HVAC housings and pantographs).
 */
export interface TrainSpec {
  code:string
  series:string
  count:number
  length:number
  width:number
  height:number
  floor:number
  gauge:number
  wire:number
  doors:number[]
  doorWidth:number
  /** Enamel, waist band, secondary stripe, seats, backrest, deck, grab handles. */
  body:number
  band:number
  accent:number
  seat:number
  back:number
  deck:number
  grip:number
  number:string
}

const fleet:Record<string,TrainSpec>={}
const silver=0xd0d6da
function car(code:string, series:string, number:string, count:number, length:number, width:number,height:number,floor:number,gauge:number,
             doorCount:number,doorWidth:number,body:number,band:number,accent:number,seat:number,back:number,deck:number,grip:number){
  const pitch=doorCount===4?4.72:5.18
  const doors=Array.from({length:doorCount},(_,i)=>(i-(doorCount-1)/2)*pitch)
  const wire=4.75
  fleet[code]={code,series,number,count,length,width,height,floor,gauge,wire,doors,doorWidth,body,band,accent,seat,back,deck,grip}
}

// 서울교통공사 2000호대 VVVF 전동차 (본선 10량 / 성수지선 4량 / 신정지선 6량)
car('L2','2000','2014',10,20,3.12,3.75,1.15,1.435,4,1.30,silver,0x00a84d,0x0d5c33,0x2c6e49,0x3d8b5f,0x5a6268,0xe8ecef)
car('L2S','2000','2056',4,20,3.12,3.75,1.15,1.435,4,1.30,silver,0x00a84d,0x0d5c33,0x2c6e49,0x3d8b5f,0x5a6268,0xe8ecef)
car('L2J','2000','2045',6,20,3.12,3.75,1.15,1.435,4,1.30,silver,0x00a84d,0x0d5c33,0x2c6e49,0x3d8b5f,0x5a6268,0xe8ecef)

export function getTrainSpec(code:string):TrainSpec {
  const spec=fleet[code]
  if(!spec) throw new RangeError('Unknown metro line '+code)
  return {...spec,doors:spec.doors.slice()}
}
