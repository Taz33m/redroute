'use client';

import Image from 'next/image';
import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, ArrowRight, BusFront, CarFront, MapPinned, ShieldAlert, Waypoints } from 'lucide-react';

const inputCards = [
  {
    title: 'Campus places',
    description: 'RPI buildings, dorms, dining, parking, and key campus landmarks.',
    icon: MapPinned,
  },
  {
    title: 'Shuttle + CDTA',
    description: 'RPI shuttle context and Troy transit connections for safer multimodal trips.',
    icon: BusFront,
  },
  {
    title: 'NY crash history',
    description: 'Motor vehicle crash history is normalized into corridor-level priors for pedestrian and bicyclist exposure.',
    icon: Waypoints,
  },
  {
    title: 'NY traffic volume',
    description: 'NYSDOT AADT traffic counts raise the score on the Troy corridors that feel busiest and hardest to cross.',
    icon: CarFront,
  },
  {
    title: 'Sidewalks + curb ramps',
    description: 'NYSDOT sidewalk and curb-ramp data adds a small bonus where state-owned corridors have confirmed pedestrian infrastructure.',
    icon: Waypoints,
  },
  {
    title: '511 disruption history',
    description: 'Historical 511 events add corridor-level disruption pressure where crashes, incidents, and roadwork recur most often.',
    icon: AlertTriangle,
  },
  {
    title: 'PubSafe fallback',
    description: 'If the trip still looks too risky, RedRoute surfaces Public Safety as the better next move.',
    icon: ShieldAlert,
  },
];

export default function RedRouteLandingPage() {
  const prefersReducedMotion = useReducedMotion();
  const revealProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 20, filter: 'blur(10px)' },
        whileInView: { opacity: 1, y: 0, filter: 'blur(0px)' },
        viewport: { once: true, amount: 0.35 },
        transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] },
      };
  const staggeredProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 24, filter: 'blur(12px)' },
        whileInView: { opacity: 1, y: 0, filter: 'blur(0px)' },
        viewport: { once: true, amount: 0.2 },
        transition: { duration: 0.72, ease: [0.22, 1, 0.36, 1], delay: 0.08 },
      };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#120d0c] text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(185,28,28,0.38),transparent_32%),radial-gradient(circle_at_top_right,rgba(255,255,255,0.12),transparent_18%),linear-gradient(135deg,#160f0e_0%,#241311_42%,#130c0b_100%)]" />
      <div className="absolute inset-x-0 top-[-18%] h-[28rem] bg-[radial-gradient(circle,rgba(248,113,113,0.18),transparent_55%)] blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-6 py-8 sm:px-8 lg:px-10">
        <header className="flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-3">
            <div className="relative h-11 w-11 overflow-hidden rounded-2xl border border-white/15 bg-white/10 shadow-[0_12px_40px_rgba(0,0,0,0.22)] backdrop-blur">
              <Image
                src="/logov1.png"
                alt="RedRoute"
                fill
                className="object-cover"
                sizes="44px"
                priority
              />
            </div>
            <div>
              <div className="text-sm font-semibold uppercase tracking-[0.22em] text-red-200/85">
                RedRoute
              </div>
            </div>
          </Link>

          <Link
            href="/map"
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white shadow-[0_12px_30px_rgba(0,0,0,0.18)] backdrop-blur transition hover:bg-white/16"
          >
            Open navigator
            <ArrowRight className="h-4 w-4" />
          </Link>
        </header>

        <section className="grid min-h-[calc(100vh-7rem)] items-center gap-8 py-10 lg:grid-cols-[1.02fr_0.98fr] lg:gap-10 lg:py-14">
          <motion.div className="max-w-2xl" {...revealProps}>
            <div className="inline-flex items-center gap-2 rounded-full border border-red-300/18 bg-red-400/10 px-4 py-2 text-sm text-red-100/92 backdrop-blur">
              <Waypoints className="h-4 w-4" />
              Walk, shuttle, CDTA, PubSafe
            </div>

            <h1 className="mt-6 max-w-4xl text-4xl font-semibold tracking-[-0.04em] text-white sm:text-5xl lg:text-6xl">
              RedRoute finds the safer way through campus and Troy.
            </h1>

            <p className="mt-5 max-w-xl text-lg leading-8 text-white/76 sm:text-xl">
              It compares walking, shuttle, and CDTA options against campus context, NY crash
              history, and NY traffic volume, then recommends one red route and a better fallback
              when the trip still looks too exposed.
            </p>

            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                href="/map"
                className="inline-flex items-center gap-2 rounded-full bg-[#b91c1c] px-6 py-3 text-sm font-semibold text-white shadow-[0_18px_45px_rgba(185,28,28,0.36)] transition hover:bg-[#991b1b]"
              >
                Launch RedRoute
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/8 px-6 py-3 text-sm font-semibold text-white/88 backdrop-blur transition hover:bg-white/14"
              >
                How it works
              </a>
            </div>

            <div className="mt-10 hidden items-center gap-3 text-sm text-white/42 lg:inline-flex">
              <span className="h-px w-12 bg-white/16" />
              Scroll to see the inputs behind the route
            </div>
          </motion.div>

          <motion.div className="relative" {...staggeredProps}>
            <div className="absolute inset-0 rounded-[2rem] bg-[radial-gradient(circle_at_top_left,rgba(248,113,113,0.26),transparent_40%),radial-gradient(circle_at_bottom_right,rgba(255,255,255,0.12),transparent_28%)] blur-2xl" />
            <div className="relative overflow-hidden rounded-[2rem] border border-white/15 bg-white/8 p-5 shadow-[0_28px_80px_rgba(0,0,0,0.34)] backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-[0.22em] text-red-200/80">
                    Example route
                  </div>
                  <div className="mt-2 text-2xl font-semibold text-white">One red route, ranked first</div>
                </div>
                <div className="rounded-full border border-red-300/20 bg-red-400/10 px-3 py-1 text-xs font-medium text-red-100">
                  RPI + Troy
                </div>
              </div>

              <div className="mt-5 space-y-3">
                <div className="rounded-[1.5rem] border border-red-300/22 bg-gradient-to-r from-red-950/90 via-red-900/70 to-red-800/28 p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-red-100/70">
                        Recommended
                      </div>
                      <div className="mt-2 text-xl font-semibold text-white">Student Union → Downtown Troy</div>
                      <p className="mt-2 max-w-sm text-sm leading-6 text-white/70">
                        Less exposed walking, stronger transit handoff.
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/10 px-4 py-3 text-right backdrop-blur">
                      <div className="text-3xl font-semibold text-white">1st</div>
                      <div className="text-xs uppercase tracking-[0.18em] text-red-100/72">Safer</div>
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { label: '2nd', title: 'Direct walk', tone: 'border-red-400/18 bg-white/5 text-white/74' },
                    { label: '3rd', title: 'Shuttle + CDTA via Walkover', tone: 'border-red-300/10 bg-white/5 text-white/58' },
                  ].map((route) => (
                    <div key={route.label} className={`rounded-[1.35rem] border p-4 ${route.tone}`}>
                      <div className="text-xs font-semibold uppercase tracking-[0.18em]">{route.label}</div>
                      <div className="mt-2 text-base font-semibold">{route.title}</div>
                    </div>
                  ))}
                </div>

              </div>
            </div>
          </motion.div>
        </section>

        <motion.section
          id="how-it-works"
          className="border-t border-white/10 py-14 sm:py-20"
          {...staggeredProps}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.22em] text-red-200/76">
                How it works
              </div>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-white sm:text-3xl">
                The red route is shaped by real campus, transit, and NY data.
              </h2>
            </div>
            <p className="max-w-xl text-sm leading-6 text-white/60 sm:text-base">
              RedRoute is not just drawing a line on a map. It blends campus search, transit
              options, NY crash history, and NYSDOT traffic counts before recommending the route.
            </p>
          </div>

          <div className="mt-8 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {inputCards.map((point, index) => {
              const Icon = point.icon;
              return (
                <motion.article
                  key={point.title}
                  className="rounded-[1.5rem] border border-white/12 bg-white/6 p-5 backdrop-blur"
                  initial={prefersReducedMotion ? undefined : { opacity: 0, y: 18, filter: 'blur(10px)' }}
                  whileInView={prefersReducedMotion ? undefined : { opacity: 1, y: 0, filter: 'blur(0px)' }}
                  viewport={{ once: true, amount: 0.35 }}
                  transition={{
                    duration: 0.55,
                    delay: prefersReducedMotion ? 0 : index * 0.08,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  <div className="flex items-center justify-between">
                    <div className="inline-flex rounded-2xl bg-white/10 p-2 text-red-200">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="text-xs font-semibold uppercase tracking-[0.18em] text-white/38">
                      0{index + 1}
                    </div>
                  </div>
                  <h3 className="mt-6 text-xl font-semibold text-white">{point.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-white/62">{point.description}</p>
                </motion.article>
              );
            })}
          </div>
        </motion.section>
      </div>
    </main>
  );
}
