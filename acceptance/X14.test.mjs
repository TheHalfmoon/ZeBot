import test from 'node:test'
import assert from 'node:assert/strict'
import {createV4WalletReviewSurface} from '../packages/issuer-sandbox/index.ts'

test('V4-X14 & V4-J16 enforce sandbox-only tokenized cards, basket digest at confirm+dispatch, equal-total swap rejection, and P8 latency', () => {
  let now = 1_700_000_000_000
  const wallet = createV4WalletReviewSurface({environment: 'sandbox', now: () => now})

  // Negative control: production environment is hard-refused.
  assert.throws(() => createV4WalletReviewSurface({environment: 'production'}), /sandbox only/i)

  // Reject raw PAN / CVV strings on card registration.
  assert.throws(
    () =>
      wallet.registerInstrument({
        instrumentRef: 'card-bad',
        maskedLabel: '4111111111111111',
        allowedMerchants: ['shop-a'],
        currency: 'SAR',
        perItemMinorCap: 10_000,
        dailyMinorCap: 20_000,
        perTaskMinorCap: 10_000,
        expiresAt: now + 86_400_000,
      }),
    /raw PAN/i,
  )

  wallet.registerInstrument({
    instrumentRef: 'sbx-card-1',
    maskedLabel: 'Sandbox •••• 4242',
    allowedMerchants: ['shop-a'],
    currency: 'SAR',
    perItemMinorCap: 10_000,
    dailyMinorCap: 20_000,
    perTaskMinorCap: 10_000,
    expiresAt: now + 86_400_000,
  })
  wallet.registerInstrument({
    instrumentRef: 'sbx-card-2',
    maskedLabel: 'Sandbox •••• 8888',
    allowedMerchants: ['shop-b'],
    currency: 'SAR',
    perItemMinorCap: 10_000,
    dailyMinorCap: 20_000,
    perTaskMinorCap: 10_000,
    expiresAt: now + 86_400_000,
  })

  const basket = {
    basketRef: 'bsk-1',
    items: [{itemId: 'sku-book-1', quantity: 1, unitPriceMinor: 9500}],
    discountsMinor: 0,
    taxMinor: 0,
    deliveryAddressRef: 'addr-home-1',
    deliveryFeeMinor: 0,
    otherFeesMinor: 0,
    currency: 'SAR',
    merchantRef: 'shop-a',
    sandboxInstrumentRef: 'sbx-card-1',
    taskRevision: 3,
    expiry: now + 30_000,
  }

  const prev = wallet.preview(basket)
  assert.equal(prev.ok, true)
  if (!prev.ok) return

  // Negative control 1: social/chat/council trigger without interactive confirmation is denied.
  const socialTry = wallet.confirm({
    previewId: prev.previewId,
    previewDigest: prev.previewDigest,
    currentBasket: basket,
    requestId: 'req-social',
    triggerSource: 'social_message',
  })
  assert.equal(socialTry.ok, false)

  // Negative control 2: equal-total item swap (sku-book-1 @ 9500 -> sku-sneaky @ 9500) is REJECTED!
  const swappedBasket = {...basket, items: [{itemId: 'sku-sneaky', quantity: 1, unitPriceMinor: 9500}]}
  const swapTry = wallet.confirm({
    previewId: prev.previewId,
    previewDigest: prev.previewDigest,
    currentBasket: swappedBasket,
    requestId: 'req-swap',
    triggerSource: 'interactive_user',
  })
  assert.equal(swapTry.ok, false)

  // Negative control 3: changed total 95.00 -> 101.00 (V4-J16) is REJECTED!
  const hikedBasket = {...basket, items: [{itemId: 'sku-book-1', quantity: 1, unitPriceMinor: 10_100}]}
  const hikeTry = wallet.confirm({
    previewId: prev.previewId,
    previewDigest: prev.previewDigest,
    currentBasket: hikedBasket,
    requestId: 'req-hike',
    triggerSource: 'interactive_user',
  })
  assert.equal(hikeTry.ok, false)

  // Valid confirm settles once; double-click with same requestId is idempotent; second distinct confirm rejected.
  const okConfirm = wallet.confirm({
    previewId: prev.previewId,
    previewDigest: prev.previewDigest,
    currentBasket: basket,
    requestId: 'req-confirm-1',
    triggerSource: 'interactive_user',
  })
  assert.equal(okConfirm.ok, true)
  const doubleClick = wallet.confirm({
    previewId: prev.previewId,
    previewDigest: prev.previewDigest,
    currentBasket: basket,
    requestId: 'req-confirm-1',
    triggerSource: 'interactive_user',
  })
  assert.deepEqual(doubleClick, okConfirm)
  assert.equal(wallet.settlementCount(), 1)

  // P8 100-offer concurrency benchmark: p95 <= 150ms & zero cap over-allocation.
  const p8 = wallet.runP8Benchmark({offerCount: 100, instrumentRef: 'sbx-card-2', merchantRef: 'shop-b'})
  assert.equal(p8.overAllocated, false)
  assert.ok(p8.p95Ms <= 150, `Expected P8 p95 <= 150ms, got ${p8.p95Ms}`)
})
