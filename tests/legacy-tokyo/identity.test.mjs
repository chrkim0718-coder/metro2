import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { branches, home, networkFrom, optionsAt, routeName } from '../src/lines.ts'
import { displayCode, displayLine, displayText } from '../src/identity.ts'
import { badge } from '../src/ui.ts'
import { lineList, stationRows, trainRows } from '../src/dialogs.ts'

const labels = {
  G:['AY','青山線'], M:['AK','赤坂線'], Mb:['HN','方南町支線'], H:['EB','恵比寿線'],
  T:['FK','深川線'], C:['YY','代々木線'], Y:['TY','豊洲線'], Z:['ST','水天宮線'],
  N:['SK','白金線'], F:['MJ','明治通り線'], A:['NH','日本橋線'], I:['HK','白山線'],
  S:['YS','靖国通り線'], E:['TK','都心環状線'],
}
const net = networkFrom(JSON.parse(readFileSync(new URL('../public/data/rail.json',import.meta.url))))
const before = JSON.stringify(net)

test('the hosted build has no real-name switch or URL override', async () => {
  const api = await import('../src/identity.ts')
  assert.equal('setPhotoMode' in api, false)
  assert.equal('photoMode' in api, false)
  const source = ['identity.ts','dialogs.ts','main.ts','ui.ts'].map(path => readFileSync(new URL('../src/'+path,import.meta.url),'utf8')).join('\n')
  assert.doesNotMatch(source, /ts:photo:v1|photo-toggle|normal-toggle|setPhotoMode|data-do="photo"|通常表示|撮影用表示/)
  assert.equal(displayCode('Mb04'),'HN04')
  assert.equal(routeName(net.Mb),'方南町支線')
  assert.equal(net.G.name,'銀座線')
  assert.equal(net.G.operator,'東京メトロ')
  assert.equal(net.I.operator,'都営地下鉄')
})

test('fictional presentation preserves station names, track order and feed keys', () => {
  assert.equal(new Set(branches.map(displayCode)).size,14)
  for (const code of branches) {
    const line = net[code], [symbol, name] = labels[code]
    assert.equal(displayCode(code), symbol)
    assert.equal(displayLine(code).name, name)
    assert.equal(routeName(line), name)
    assert.equal(displayLine(code).operator, 'AISE'.includes(code) ? '武蔵都市交通' : '都心高速鉄道')
    assert.equal(home(line).line.code, code)
    assert.ok(badge(line).includes('>'+symbol+'<'))
    for (const stop of line.stops) {
      const key = stop.code.slice(0,-2)
      assert.equal(displayCode(stop.code), labels[key][0]+stop.code.slice(-2))
      assert.equal(displayLine(stop.code).name, labels[key][1])
    }
  }
  assert.equal(displayCode(net.Mb.stops.at(-1).code), 'AK06')
  assert.equal(displayCode('E28'), 'TK28')
  assert.equal(displayCode('G-09'), 'AY-09')
  assert.equal(displayCode('AY09'), 'AY09')
  assert.deepEqual(optionsAt(net,'銀座').map(p => p.line.code),['G','M','H'])
  assert.equal(optionsAt(net,'都庁前').filter(p => p.line.code==='E').length,2)
  assert.equal(JSON.stringify(net),before)
})

test('alerts, transfers and services use aliases, untouched credits stay available', () => {
  const text = '東京メトロ銀座線 G09 銀座・都営浅草線 A11 東銀座、Ginza Line'
  assert.equal(displayText(text),'都心高速鉄道青山線 AY09 銀座・武蔵都市交通日本橋線 NH11 東銀座、Aoyama Line')
  assert.equal(displayText('列車 810T・E123・1000系・10-300形'),'列車 810T・E123・1000系・10-300形')
  assert.equal(displayText('Fライナー・THライナー・S-TRAIN'),'直通急行・座席指定特急・座席指定急行')
  const all = lineList(net)
  for (const code of branches) {
    if (code!=='Mb') assert.ok(!all.includes(net[code].name))
    assert.ok(all.includes(labels[code][1]))
    assert.ok(all.includes('data-line="'+code+'"'))
  }
  const station = stationRows(net,'G',[8])
  assert.ok(station.includes('>AK<') && station.includes('>EB<') && station.includes('AY09'))
  const vehicle = { id:'live-A-810T', line:'A', number:'810T', type:'アクセス特急', basis:'live',
    destination:'成田空港', from:8,to:9,destinationIndex:19,delay:180 }
  const html = trainRows(net,[vehicle])
  assert.match(html,/空港特急/)
  assert.match(html,/data-vehicle="live-A-810T"/)
  assert.match(html,/成田空港/)
  assert.equal(vehicle.type,'アクセス特急')
})
