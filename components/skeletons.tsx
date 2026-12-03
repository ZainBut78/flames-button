/** Loading skeletons shaped like the real layout, so nothing jumps when content arrives. */

export function MenuSkeleton({ cards = 8 }: { cards?: number }) {
  return (
    <section aria-busy="true" aria-label="Loading the menu" className="pt-16 pb-8 md:pt-24">
      <div className="mx-auto mb-6 flex max-w-6xl flex-col gap-3 px-4 md:mb-8">
        <div className="skeleton h-3 w-24 rounded-full" />
        <div className="skeleton h-12 w-3/4 max-w-md rounded-xl" />
        <div className="skeleton h-4 w-2/3 max-w-sm rounded-full" />
      </div>
      <div className="sticky top-16 z-30 border-y border-border/60 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl gap-2 overflow-hidden px-4 py-3">
          {[88, 72, 64, 96, 72, 112, 96, 64].map((w, i) => (
            <div key={i} className="skeleton h-9 shrink-0 rounded-full" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pt-12">
        <div className="mb-5 flex items-center justify-between border-b border-border/60 pb-3">
          <div className="skeleton h-8 w-40 rounded-lg" />
          <div className="skeleton h-3 w-14 rounded-full" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-5 lg:grid-cols-4">
          {Array.from({ length: cards }, (_, i) => (
            <div key={i} className="rounded-3xl border border-border bg-card p-2.5 md:p-3">
              <div className="skeleton aspect-[4/3] rounded-2xl" />
              <div className="skeleton mt-3 h-4 w-4/5 rounded-full" />
              <div className="skeleton mt-2 h-3 w-full rounded-full" />
              <div className="mt-4 flex items-center justify-between">
                <div className="skeleton h-5 w-14 rounded-full" />
                <div className="skeleton size-10 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function HeroSkeleton() {
  return (
    <section aria-busy="true" aria-label="Loading" className="pt-24 pb-14 md:pt-28">
      <div className="mx-auto grid max-w-6xl items-center gap-6 px-4 md:grid-cols-2 md:gap-10">
        <div className="order-2 flex flex-col gap-3 md:order-1">
          <div className="skeleton h-3 w-28 rounded-full" />
          <div className="skeleton h-16 w-4/5 rounded-xl md:h-24" />
          <div className="skeleton h-16 w-3/5 rounded-xl md:h-24" />
          <div className="skeleton mt-2 h-4 w-3/4 max-w-sm rounded-full" />
          <div className="skeleton mt-4 h-14 w-44 rounded-full" />
        </div>
        <div className="order-1 md:order-2">
          <div className="skeleton mx-auto aspect-square w-full max-w-[520px] rounded-full opacity-60" />
        </div>
      </div>
    </section>
  )
}
