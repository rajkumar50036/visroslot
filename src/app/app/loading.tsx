export default function DashboardLoading() {
  return (
    <div className="p-4 sm:p-6 space-y-4 animate-pulse">
      <div className="h-8 w-48 rounded-xl bg-slate-200 dark:bg-navy-800" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="h-24 rounded-2xl bg-slate-200 dark:bg-navy-800" />
        <div className="h-24 rounded-2xl bg-slate-200 dark:bg-navy-800" />
        <div className="h-24 rounded-2xl bg-slate-200 dark:bg-navy-800" />
        <div className="h-24 rounded-2xl bg-slate-200 dark:bg-navy-800" />
      </div>
      <div className="h-64 rounded-2xl bg-slate-200 dark:bg-navy-800" />
    </div>
  );
}
