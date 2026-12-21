import { Empty } from "@/components/app/blocks";

export default function NotFound() {
  return (
    <div className="page">
      <Empty icon="search" title="Not available" action={<a className="btn" href="/app/today">Back to Today</a>}>
        It may have been removed, or it isn't shared with you.
      </Empty>
    </div>
  );
}
