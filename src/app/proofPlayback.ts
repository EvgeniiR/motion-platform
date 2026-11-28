import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Lesson } from '../domain/model'
import { q } from '../domain/rational'
import type { ProofMoment } from '../solver/evidence'

interface ReplaySession { source: Lesson; through: string; moment: ProofMoment }

export function extendForProof(lesson: Lesson, through: string): Lesson {
  return q(through).cmp(lesson.scene.duration) > 0
    ? {...lesson, scene: {...lesson.scene, duration: through}}
    : lesson
}

/** This display source must be resolved afresh: an earlier relative projection
 * may omit a later change of rate. It is never the authored notebook document. */
export function useProofPlayback(lesson: Lesson) {
  const [session, setSession] = useState<ReplaySession>()
  const pending = useRef<{source: Lesson; moment: ProofMoment} | undefined>(undefined)
  const current = session?.source === lesson ? session : undefined
  useLayoutEffect(() => {
    if (session && session.source !== lesson) {
      pending.current = undefined
      setSession(undefined)
    }
  }, [lesson, session])
  const through = current?.through ?? lesson.scene.duration
  const viewSource = useMemo(() => extendForProof(lesson, through), [lesson, through])
  const replay = useCallback((target: ProofMoment) => {
    const time = q(target.minutes)
    if (time.cmp(0) < 0) return
    const moment = {...target, minutes:time.toString()}
    pending.current = {source:lesson, moment}
    setSession(previous => {
      const oldEnd = previous?.source === lesson ? previous.through : lesson.scene.duration
      return {source:lesson, through:time.cmp(oldEnd) > 0 ? moment.minutes : oldEnd, moment}
    })
  }, [lesson])
  const takePending = useCallback(() => {
    const request = pending.current
    pending.current = undefined
    return request?.source === lesson ? request.moment : undefined
  }, [lesson])
  const reset = useCallback(() => {
    pending.current = undefined
    setSession(undefined)
  }, [])
  return {viewSource, moment: current?.moment, replay, takePending, reset}
}
