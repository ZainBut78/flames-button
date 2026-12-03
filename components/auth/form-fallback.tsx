/** Static placeholder while the form (which reads the URL) loads. Same shape, so nothing jumps. */
export function FormFallback() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skeleton h-12 w-3/4 rounded-xl" />
      <div className="skeleton mt-4 h-4 w-full rounded-full" />
      <div className="mt-8 space-y-4">
        <div className="skeleton h-12 w-full rounded-xl" />
        <div className="skeleton h-12 w-full rounded-xl" />
        <div className="skeleton h-12 w-full rounded-full" />
      </div>
    </div>
  )
}
