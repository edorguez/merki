import { useEffect, useRef } from 'react'
import { useReducedMotion } from '../../hooks/home/useReducedMotion'
import { usePageMeta } from '../../hooks/usePageMeta'
import { ProgressBar } from './ProgressBar'
import { TopNavBar } from './TopNavBar'
import { HeroSection } from './HeroSection'
import { FeaturesSection } from './FeaturesSection'
import { ProductShowcase } from './ProductShowcase'
import { SocialProofSection } from './SocialProofSection'
import { CtaSection } from './CtaSection'
import { Footer } from './Footer'
import styles from '../../App.module.scss'

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function HomePage() {
  const reduced = useReducedMotion()
  const containerRef = useRef<HTMLDivElement>(null)

  usePageMeta(
    'Merki - Calcula tu carrito en segundos',
    'La forma más rápida de gestionar tus compras con doble moneda en Venezuela. Descarga gratis ahora y experimenta conversiones precisas en tiempo real.',
    '/',
  )

  useEffect(() => {
    if (reduced) return

    let alive = true
    let ctx: { revert(): void } | null = null

    // GSAP is code-split so it doesn't ship in the initial landing bundle.
    const init = async () => {
      const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
        import('gsap'),
        import('gsap/ScrollTrigger'),
      ])
      gsap.registerPlugin(ScrollTrigger)

      if (!alive || !containerRef.current) return

      ctx = gsap.context(() => {
        // Hero entrance — staggered reveal (translate only, so the LCP text
        // never sits at a reduced opacity that hurts contrast or paint timing).
        // Skip if user already scrolled past top before idle GSAP init.
        if (window.scrollY < 40) {
          gsap.from('.gsap-hero-text', {
            y: 32,
            duration: 0.9,
            stagger: 0.12,
            ease: 'power3.out',
          })
        }

        // Scroll indicator fades as you leave hero
        gsap.to('.gsap-scroll-indicator', {
          opacity: 0,
          scrollTrigger: { trigger: '#hero', start: 'top top', end: '60% top', scrub: 0.5 },
        })

        // Feature cards + social cards — only hide/animate elements still below the fold
        const revealTargets = gsap.utils
          .toArray<HTMLElement>('.gsap-reveal')
          .filter(el => el.getBoundingClientRect().top > window.innerHeight * 0.92)

        if (revealTargets.length > 0) {
          gsap.set(revealTargets, { y: 40, opacity: 0 })
          ScrollTrigger.batch(revealTargets, {
            start: 'top 88%',
            onEnter: batch =>
              gsap.to(batch, {
                y: 0,
                opacity: 1,
                duration: 0.7,
                stagger: 0.12,
                ease: 'power2.out',
                overwrite: true,
              }),
          })
        }

        // Product showcase — desktop-only phone entrance + bubble pop
        const mm = gsap.matchMedia()
        mm.add('(min-width: 1024px)', () => {
          gsap.from('.gsap-showcase-enter', {
            y: 90,
            rotationY: -18,
            rotationX: 6,
            opacity: 0,
            duration: 1,
            ease: 'power3.out',
            scrollTrigger: { trigger: '#la-app', start: 'top 75%', toggleActions: 'play none none reverse' },
          })

          gsap.from('.gsap-showcase-bubble', {
            scale: 0,
            opacity: 0,
            duration: 0.7,
            ease: 'back.out(1.8)',
            delay: 0.5,
            scrollTrigger: { trigger: '#la-app', start: 'top 70%', toggleActions: 'play none none reverse' },
          })
        })

        // Parallax drift for elements marked with .gsap-parallax
        gsap.utils.toArray<HTMLElement>('.gsap-parallax').forEach((el) => {
          gsap.to(el, {
            y: -48,
            ease: 'none',
            scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: 0.6 },
          })
        })

        // Section titles reveal through a line mask
        gsap.utils.toArray<HTMLElement>('.mask-line').forEach((el) => {
          gsap.from(el, {
            yPercent: 115,
            duration: 0.9,
            ease: 'power3.out',
            scrollTrigger: { trigger: el, start: 'top 90%', toggleActions: 'play none none reverse' },
          })
        })

        // CTA card — pop in
        gsap.from('#cta-card', {
          scale: 0.85,
          opacity: 0,
          y: 40,
          duration: 0.9,
          ease: 'power2.out',
          scrollTrigger: { trigger: '#cta-section', start: 'top 85%', toggleActions: 'play none none reverse' },
        })
      }, containerRef)

      ScrollTrigger.refresh()
    }

    // Load GSAP after first paint so it stays out of the LCP critical path.
    const canIdle = typeof window.requestIdleCallback === 'function'
    let schedule: number | undefined
    const run = () => void init()
    if (canIdle) {
      schedule = window.requestIdleCallback(run, { timeout: 2000 })
    } else {
      schedule = window.setTimeout(run, 600)
    }

    return () => {
      alive = false
      if (canIdle) window.cancelIdleCallback(schedule!)
      else window.clearTimeout(schedule)
      ctx?.revert()
    }
  }, [reduced])

  // Mouse tilt for the showcase phone (desktop only, runs only while visible and active)
  useEffect(() => {
    if (reduced) return
    const isDesktop = window.matchMedia('(min-width: 1024px)').matches
    if (!isDesktop) return

    const root = containerRef.current
    if (!root) return

    const phone = root.querySelector<HTMLElement>('.gsap-showcase-phone')
    if (!phone) return

    const observeTarget = root.querySelector<HTMLElement>('#la-app') ?? phone
    const tilt = { x: 0, y: 0, tx: 0, ty: 0 }
    let rafId = 0
    let visible = false

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    }

    const loop = () => {
      rafId = 0
      tilt.x += (tilt.tx - tilt.x) * 0.08
      tilt.y += (tilt.ty - tilt.y) * 0.08

      if (Math.abs(tilt.tx - tilt.x) < 0.01 && Math.abs(tilt.ty - tilt.y) < 0.01) {
        tilt.x = tilt.tx
        tilt.y = tilt.ty
        phone.style.transform = `rotateY(${tilt.x}deg) rotateX(${-tilt.y}deg)`
        return
      }

      phone.style.transform = `rotateY(${tilt.x}deg) rotateX(${-tilt.y}deg)`
      if (visible) {
        rafId = requestAnimationFrame(loop)
      }
    }

    const startLoop = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(loop)
      }
    }

    const onMove = (e: MouseEvent) => {
      const rect = phone.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      tilt.tx = clamp(((e.clientX - cx) / rect.width) * 10, -10, 10)
      tilt.ty = clamp(((e.clientY - cy) / rect.height) * 8, -8, 8)
      startLoop()
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        const nowVisible = entry.isIntersecting
        if (nowVisible === visible) return
        visible = nowVisible
        if (visible) {
          window.addEventListener('mousemove', onMove, { passive: true })
        } else {
          window.removeEventListener('mousemove', onMove)
          stopLoop()
        }
      },
      { threshold: 0 },
    )

    observer.observe(observeTarget)

    return () => {
      observer.disconnect()
      window.removeEventListener('mousemove', onMove)
      stopLoop()
      phone.style.transform = ''
    }
  }, [reduced])

  return (
    <div ref={containerRef} className={styles.app}>
      <ProgressBar />
      <TopNavBar />
      <main>
        <HeroSection />
        <FeaturesSection />
        <ProductShowcase />
        <SocialProofSection />
        <CtaSection />
      </main>
      <Footer />
    </div>
  )
}
