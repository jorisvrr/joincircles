import { Rows, Title } from "@/components/app/skeletons";

export default function Loading() {
  return (
    <div className="page" role="status" aria-busy="true" aria-label="Loading">
      <Title />
      <span className="skeleton" style={{ display: "block", height: 34, borderRadius: 10, marginBottom: 16 }} />
      <Rows count={7} />
    </div>
  );
}
