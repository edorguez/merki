import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/home/useReducedMotion'

interface CounterProps {
  target: number
  suffix?: string
  isFloat?: boolean
  duration?: number
}

export function Counter({ target, suffix = '', isFloat = false, duration = 2000 }: CounterProps) {
  const reduced = useReducedMotion()
  const [count, setCount] = useState(0)
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (reduced) return

    const el = ref.current
    if (!el) return

    let started = false
    let rafId = 0

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !started) {
          started = true
          const startTime = performance.now()

          const animate = (now: number) => {
            const elapsed = now - startTime
            const progress = Math.min(elapsed / duration, 1)
            const eased = 1 - Math.pow(1 - progress, 3)
            const current = eased * target

            setCount(isFloat ? parseFloat(current.toFixed(1)) : Math.round(current))

            if (progress < 1) {
              rafId = requestAnimationFrame(animate)
            }
          }

          rafId = requestAnimationFrame(animate)
          observer.disconnect()
        }
      },
      { threshold: 0.5 },
    )

    observer.observe(el)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(rafId)
    }
  }, [target, isFloat, duration, reduced])

  const displayedCount = reduced ? target : count

  return (
    <span ref={ref} aria-label={`${target}${suffix}`}>
      <span aria-hidden="true">
        {displayedCount}
        {suffix}
      </span>
    </span>
  )
}
