import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {
  ADSENSE_CLIENT,
  PauseAdController,
  shouldShowPauseAd,
} from '../src/ads.ts'

function fakeSlot() {
  return { hidden: true, innerHTML: '', dataset: {} }
}

test('PlayHanja AdSense publisher ID is reused in ads.txt and index.html', () => {
  const adsTxt = readFileSync(new URL('../public/ads.txt', import.meta.url), 'utf8')
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.ok(adsTxt.includes('pub-3321070604000141'))
  assert.ok(indexHtml.includes(`content="${ADSENSE_CLIENT}"`))
})

test('Visibility policy allows ads ONLY while paused (manual or auto)', () => {
  assert.equal(shouldShowPauseAd('loading', false), false)
  assert.equal(shouldShowPauseAd('on', false), false)
  assert.equal(shouldShowPauseAd('on', true), false)
  assert.equal(shouldShowPauseAd('pause', false), true, 'auto-pause shows pause ad')
  assert.equal(shouldShowPauseAd('route', false), false)
  assert.equal(shouldShowPauseAd('chart', false), false)
  assert.equal(shouldShowPauseAd('finish', false), false)
  assert.equal(shouldShowPauseAd('off', false), false)
  assert.equal(shouldShowPauseAd('pause', true), true, 'explicit user pause shows pause ad')
})

test('Initial load, driving, and station stop never request SDK or show ads', async () => {
  let sdkCalls = 0
  let pushes = 0
  const ctrl = new PauseAdController({
    isAllowedHost: () => true,
    loadSdk: async () => { sdkCalls++; return true },
    pushAd: () => { pushes++ },
  })
  const slot = fakeSlot()
  assert.equal(await ctrl.sync('loading', false, slot), false)
  assert.equal(await ctrl.sync('on', false, slot), false)
  assert.equal(ctrl.isVisible, false)
  assert.equal(slot.hidden, true)
  assert.equal(sdkCalls, 0)
  assert.equal(pushes, 0)
})

test('User pause shows ad once, duplicate sync does not duplicate push, and resume hides immediately', async () => {
  let sdkCalls = 0
  let pushes = 0
  const ctrl = new PauseAdController({
    slotId: '1234567890',
    isAllowedHost: () => true,
    loadSdk: async () => { sdkCalls++; return true },
    pushAd: () => { pushes++ },
  })
  const slot = fakeSlot()

  assert.equal(await ctrl.sync('pause', true, slot), true)
  assert.equal(ctrl.isVisible, true)
  assert.equal(slot.hidden, false)
  assert.ok(slot.innerHTML.includes(ADSENSE_CLIENT))
  assert.ok(slot.innerHTML.includes('data-ad-slot="1234567890"'))
  assert.equal(pushes, 1)

  // Calling sync again while already mounted on the same container must not duplicate push
  assert.equal(await ctrl.sync('pause', true, slot), true)
  assert.equal(pushes, 1)

  // Resume immediately hides and clears the slot
  ctrl.hide()
  assert.equal(ctrl.isVisible, false)
  assert.equal(slot.hidden, true)
  assert.equal(slot.innerHTML, '')

  // Second pause/resume cycle cleanly mounts a fresh slot without leaving duplicates
  const slot2 = fakeSlot()
  assert.equal(await ctrl.sync('pause', true, slot2), true)
  assert.equal(pushes, 2)
  ctrl.hide()
  assert.equal(slot2.hidden, true)
  assert.equal(sdkCalls, 2)
})

test('Resuming while ad SDK is still loading cancels late ad display', async () => {
  let resolveSdk
  let pushes = 0
  const ctrl = new PauseAdController({
    isAllowedHost: () => true,
    loadSdk: () => new Promise(r => { resolveSdk = r }),
    pushAd: () => { pushes++ },
  })
  const slot = fakeSlot()

  const pending = ctrl.sync('pause', true, slot)
  // User clicks Resume before SDK finishes loading
  ctrl.hide()
  assert.equal(ctrl.isVisible, false)
  assert.equal(slot.hidden, true)

  resolveSdk(true)
  const shown = await pending
  assert.equal(shown, false, 'late SDK resolution must not show ad after resume')
  assert.equal(pushes, 0, 'pushAd must not fire after resume')
  assert.equal(slot.hidden, true)
})

test('Ad SDK load failure and pushAd exceptions are safely isolated', async () => {
  const errors = []
  const ctrlFail = new PauseAdController({
    isAllowedHost: () => true,
    loadSdk: async () => false,
    pushAd: () => { throw new Error('should not be called') },
    onError: e => errors.push(e),
  })
  const slot1 = fakeSlot()
  assert.equal(await ctrlFail.sync('pause', true, slot1), false)
  assert.equal(slot1.dataset.adState, 'failed')

  const ctrlThrow = new PauseAdController({
    isAllowedHost: () => true,
    loadSdk: async () => true,
    pushAd: () => { throw new Error('ad blocker error') },
    onError: e => errors.push(e),
  })
  const slot2 = fakeSlot()
  assert.equal(await ctrlThrow.sync('pause', true, slot2), false)
  assert.equal(slot2.dataset.adState, 'failed')
  assert.equal(errors.length, 1)
})
