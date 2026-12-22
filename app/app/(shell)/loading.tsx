export default function Loading() {
  return (
    <div className="page" role="status" aria-busy="true" aria-label="Loading">
      <div className="skeleton" style={{ width: 120, height: 14, margin: "18px 0 10px" }} />
      <div className="skeleton" style={{ width: "60%", height: 38, marginBottom: 28 }} />
      <div className="skeleton" style={{ height: 120, borderRadius: 22, marginBottom: 12 }} />
      <div className="skeleton" style={{ height: 120, borderRadius: 22, marginBottom: 12 }} />
      <div className="skeleton" style={{ height: 80, borderRadius: 22 }} />
    </div>
  );
}
