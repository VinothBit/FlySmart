export default function FlightSkeleton({ count = 4 }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5 dark:border-navy-800 dark:bg-navy-900"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-slate-200 dark:bg-navy-700" />
              <div className="space-y-2">
                <div className="h-4 w-28 rounded bg-slate-200 dark:bg-navy-700" />
                <div className="h-3 w-20 rounded bg-slate-100 dark:bg-navy-800" />
              </div>
            </div>
            <div className="flex flex-1 items-center justify-between gap-6 px-4">
              <div className="h-6 w-14 rounded bg-slate-200 dark:bg-navy-700" />
              <div className="h-2 flex-1 rounded bg-slate-100 dark:bg-navy-800" />
              <div className="h-6 w-14 rounded bg-slate-200 dark:bg-navy-700" />
            </div>
            <div className="flex items-center gap-4">
              <div className="h-7 w-24 rounded bg-slate-200 dark:bg-navy-700" />
              <div className="h-9 w-24 rounded-xl bg-blue-200 dark:bg-blue-900/50" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
