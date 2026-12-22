import Link from "next/link";
import { Empty } from "@/components/app/blocks";

export default function NotFound() {
  return (
    <div className="page">
      <Empty icon="search" title="Not available" action={<Link className="btn" href="/app/today">Back to Today</Link>}>
        It may have been removed, or it isn't shared with you.
      </Empty>
    </div>
  );
}
