/** Shown the moment a link is clicked, while the page's data loads. */
export default function Loading() {
  return (
    <div role="status" aria-label="טוען" className="space-y-4 animate-pulse motion-reduce:animate-none print:hidden">
      <div className="h-8 w-48 rounded-lg bg-gray-200" />
      <div className="card h-40" />
      <div className="card h-40" />
    </div>
  );
}
