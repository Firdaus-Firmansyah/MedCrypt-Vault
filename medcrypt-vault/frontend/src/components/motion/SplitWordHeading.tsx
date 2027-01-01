import { Fragment, useLayoutEffect, useRef } from "react"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"

gsap.registerPlugin(ScrollTrigger)

export interface HeadingSegment {
  text: string
  className?: string
  lineBreakAfter?: boolean
}

interface SplitWordHeadingProps {
  as?: "h1" | "h2"
  segments: HeadingSegment[]
  className?: string
  triggerOnMount?: boolean
  delay?: number
}

export function SplitWordHeading({
  as = "h2",
  segments,
  className,
  triggerOnMount = false,
  delay = 0,
}: SplitWordHeadingProps) {
  const rootRef = useRef<HTMLHeadingElement>(null)
  const fullLabel = segments.map((s) => s.text).join(" ")

  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    if (prefersReduced) return

    const ctx = gsap.context(() => {
      gsap.from(".split-word", {
        yPercent: 115,
        opacity: 0,
        duration: 0.72,
        stagger: 0.055,
        ease: "power3.out",
        delay,
        clearProps: "transform",
        ...(triggerOnMount
          ? {}
          : {
              scrollTrigger: {
                trigger: el,
                start: "top 86%",
                once: true,
              },
            }),
      })
    }, rootRef)

    return () => ctx.revert()
  }, [delay, triggerOnMount])

  const Tag = as

  return (
    <Tag ref={rootRef} aria-label={fullLabel} className={className}>
      {segments.map((seg, segIdx) => {
        const words = seg.text.trim().split(/\s+/).filter(Boolean)
        return (
          <Fragment key={`${seg.text}-${segIdx}`}>
            <span className={seg.className}>
              {words.map((word, wordIdx) => {
                const isLastWordInSeg = wordIdx === words.length - 1
                const isLastSeg = segIdx === segments.length - 1
                const addSpace =
                  !seg.lineBreakAfter && (!isLastWordInSeg || !isLastSeg)
                return (
                  <Fragment key={`${segIdx}-${wordIdx}-${word}`}>
                    <span
                      aria-hidden="true"
                      className="inline-block overflow-hidden pb-[0.08em] align-bottom"
                    >
                      <span className="split-word inline-block will-change-transform">
                        {word}
                      </span>
                    </span>
                    {addSpace ? " " : null}
                  </Fragment>
                )
              })}
            </span>
            {seg.lineBreakAfter && <br />}
          </Fragment>
        )
      })}
    </Tag>
  )
}
