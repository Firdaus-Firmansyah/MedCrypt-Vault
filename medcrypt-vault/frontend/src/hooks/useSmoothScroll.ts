import { useCallback, useEffect, useRef } from "react"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import Lenis from "lenis"

gsap.registerPlugin(ScrollTrigger)

export function useSmoothScroll() {
  const lenisRef = useRef<Lenis | null>(null)

  useEffect(() => {
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    if (prefersReduced) return

    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      prevent: (node) =>
        Boolean(node.closest(".react-flow, [role='dialog'], [data-lenis-prevent]")),
    })

    lenisRef.current = lenis
    lenis.on("scroll", ScrollTrigger.update)

    const onTick = (time: number) => {
      lenis.raf(time * 1000)
    }
    gsap.ticker.add(onTick)
    gsap.ticker.lagSmoothing(0)

    return () => {
      gsap.ticker.remove(onTick)
      lenis.destroy()
      lenisRef.current = null
      ScrollTrigger.refresh()
    }
  }, [])

  const scrollTo = useCallback((target: string | number) => {
    const lenis = lenisRef.current
    if (lenis) {
      if (typeof target === "number") {
        lenis.scrollTo(target)
      } else {
        lenis.scrollTo(target, { offset: -72 })
      }
      return
    }

    if (typeof target === "number") {
      window.scrollTo({ top: target })
      return
    }
    const el = document.querySelector(target)
    el?.scrollIntoView()
  }, [])

  const refreshScrollTriggers = useCallback(() => {
    requestAnimationFrame(() => {
      ScrollTrigger.refresh()
    })
  }, [])

  return { scrollTo, refreshScrollTriggers }
}
