/** Display identities for the unofficial Seoul Line 2 fan simulator. */
type Label = { name:string; en:string; operator:string; operatorEn:string; short:string }

const labelsByCode: Record<string, Label> = {
  L2: {
    name: '서울 지하철 2호선',
    en: 'Seoul Line 2',
    operator: '비공식 팬 프로젝트',
    operatorEn: 'Unofficial Fan Project',
    short: '2'
  },
  L2S: {
    name: '2호선 성수지선',
    en: 'Line 2 · Seongsu Br.',
    operator: '비공식 팬 프로젝트',
    operatorEn: 'Unofficial Fan Project',
    short: '성수'
  },
  L2J: {
    name: '2호선 신정지선',
    en: 'Line 2 · Sinjeong Br.',
    operator: '비공식 팬 프로젝트',
    operatorEn: 'Unofficial Fan Project',
    short: '신정'
  }
}

export function displayLine(code:string):Label {
  return labelsByCode[code] ?? labelsByCode.L2
}

export function displayCode(code:string) {
  if (code === 'L2') return '2'
  if (code === 'L2S') return '성'
  if (code === 'L2J') return '신'
  return code
}

export function displayText(text:string) {
  return text
}

const font = '"Inter Variable","Noto Sans JP Variable","Malgun Gothic",sans-serif'

export function drawMark(c:CanvasRenderingContext2D, code:string, x:number, y:number,
  r:number, color:string, led = false) {
  const isStationCode = /^\d{3}$/.test(code)
  const text = isStationCode ? code : '2'
  c.save()
  c.translate(x,y)
  c.scale(r,r)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  // Simple dark rounded-badge with green outline (distinct from official solid green circle)
  c.beginPath()
  c.arc(0,0,.94,0,Math.PI*2)
  c.fillStyle = led ? '#090f15' : '#0f1c18'
  c.fill()
  c.lineWidth = .16
  c.strokeStyle = color
  c.stroke()
  c.fillStyle = '#f2fff8'
  if (isStationCode) {
    c.font = '800 .68px ' + font
    c.fillText(text,0,.04,1.5)
  } else {
    c.font = '800 1.05px ' + font
    c.fillText(text,0,.05,1.4)
  }
  c.restore()
}

const fanMark = {
  bg: '#102119',
  stroke: '#00A84D',
}

export function operatorSvg(_code:string) {
  return `<svg class="operator-symbol" aria-hidden="true" width="18" height="18" viewBox="0 0 100 100"><rect x="6" y="6" width="88" height="88" rx="26" fill="${fanMark.bg}" stroke="${fanMark.stroke}" stroke-width="8"/><circle cx="50" cy="50" r="24" fill="none" stroke="#e9fff2" stroke-width="9"/><circle cx="50" cy="50" r="7" fill="${fanMark.stroke}"/></svg>`
}

export function drawOperator(c:CanvasRenderingContext2D, _code:string, x:number, y:number, halfSize:number) {
  c.save()
  c.translate(x-halfSize, y-halfSize)
  c.scale(halfSize/50,halfSize/50)
  c.beginPath(); c.roundRect(6,6,88,88,26)
  c.fillStyle = fanMark.bg; c.fill()
  c.lineWidth = 8; c.strokeStyle = fanMark.stroke; c.stroke()
  c.beginPath(); c.arc(50,50,24,0,Math.PI*2)
  c.lineWidth = 9; c.strokeStyle = '#e9fff2'; c.stroke()
  c.beginPath(); c.arc(50,50,7,0,Math.PI*2)
  c.fillStyle = fanMark.stroke; c.fill()
  c.restore()
}
