import { nanoid } from './nanoid.js'
import { getDB } from './db.js'
import { getActiveProfile, getCultivationKey, getCultivationState } from './cultivation.js'
import { ownsProgress } from './quyHu.js'

// The receipt is committed in the same state write as EXP. Keep the in-flight
// ID locally until the separate legacy seconds counter has been cleared.
export function finishReadingCycle(profile, userId, grant) {
  const timer = getCultivationKey('pending_seconds', profile)
  const marker = timer + ':claim'
  const state = getCultivationState(profile)
  if (getActiveProfile() !== profile || (profile === 'real' && !ownsProgress(state, userId)) ||
      !['quy_hu', 'linh_tang'].includes(state.realm) || localStorage.getItem(timer) !== '59') return null

  const prior = state.quyHuReadingCycle
  const pending = localStorage.getItem(marker)
  let result
  if (pending && prior?.id === pending) {
    result = { state, gainedExp: 0, cycleStatus: 'duplicate' }
  } else {
    const id = pending || nanoid(24)
    if (!pending) localStorage.setItem(marker, id)
    result = grant({ id, number: (prior?.number ?? 0) + 1 })
    if (!result || result.saveFailed || !['credited', 'capped'].includes(result.cycleStatus)) return null
  }
  try {
    localStorage.setItem(timer, '0')
  } catch {
    // Removing a counter also means zero. If storage is unavailable the
    // receipt above lets the next tick finish cleanup without another award.
    localStorage.removeItem(timer)
  }
  localStorage.removeItem(marker)
  return result
}

// Without Web Locks, serialize a compare-and-advance on the existing IDB
// connection. No novel is read or written. Each tab must observe a full
// second with the same counter before advancing it.
export function startFallbackTimer(seconds, advance, onError) {
  let stopped = false
  let observed = seconds()
  let timer
  async function run() {
    try {
      const db = await getDB()
      if (stopped) return
      const tx = db.transaction('novels', 'readwrite')
      await tx.store.getKey('__reader_timer_lock__')
      if (!stopped) {
        if (observed === seconds()) advance()
        observed = seconds()
      }
      await tx.done
    } catch (err) {
      onError(err)
    }
    if (!stopped) timer = setTimeout(run, 1000)
  }
  timer = setTimeout(run, 1000)
  return () => { stopped = true; clearTimeout(timer) }
}
