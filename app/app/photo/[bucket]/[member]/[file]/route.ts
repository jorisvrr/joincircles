import { memberClient } from "@/lib/server/supabase";
import { platform } from "@/lib/server/platform";

const types: Record<string, string> = { jpg: "image/jpeg", webp: "image/webp", png: "image/png" };
const refuse = (status: number) => new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * A member's photo at an address that never changes, so a browser keeps it instead of fetching it
 * again on every screen. Storage's own policies decide, as this member, whether it may be read:
 * nobody gets a photo through here that they couldn't open in Circles. Photo names are random and
 * never reused, so a copy can be kept for good; signing out clears it (Clear-Site-Data).
 */
export async function GET(_: Request, { params }: { params: Promise<{ bucket: string; member: string; file: string }> }) {
  const { bucket, member, file } = await params;
  if (!/^(avatars|media|chat)$/.test(bucket) || !/^[0-9a-f-]{36}$/.test(member) || !/^[a-z0-9-]{8,64}[.](jpg|webp|png)$/.test(file))
    return refuse(404);
  if (!platform()) return refuse(404);
  const supabase = await memberClient();
  const { data, error } = await supabase.storage.from(bucket).download(`${member}/${file}`);
  if (error || !data) return refuse(404);
  return new Response(data.stream(), {
    headers: {
      "Content-Type": types[file.split(".").pop()!],
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
