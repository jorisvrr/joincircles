import { Posts, Rows } from "@/components/app/skeletons";

export default function Loading() {
  return (
    <div className="page" role="status" aria-busy="true" aria-label="Loading">
      <div style={{ height: 52 }} />
      <Posts count={1} />
      <div className="section"><Rows count={3} avatar={36} /></div>
    </div>
  );
}
