export function Orbit() {
  return (
    <svg className="orbit" aria-hidden="true" viewBox="0 0 100 100">
      <circle
        className="ring"
        cx="50"
        cy="50"
        r="33"
        stroke="currentColor"
        fill="none"
        strokeWidth="10"
        strokeDasharray="187.763 208"
        transform="rotate(-28 50 50)"
      />
      <circle
        className="point"
        cx="73.335"
        cy="26.665"
        r="6.2"
        fill="#7AA2FF"
      />
    </svg>
  );
}
export function Instagram({
  children = "Instagram",
}: {
  children?: React.ReactNode;
}) {
  const handle = process.env.NEXT_PUBLIC_INSTAGRAM_HANDLE;
  if (!handle || !/^\w[\w.]{0,29}$/.test(handle)) return null;
  return (
    <a
      href={"https://www.instagram.com/" + handle + "/"}
      rel="noreferrer"
      target="_blank"
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
        <circle cx="12" cy="12" r="4.4" />
        <circle cx="17.6" cy="6.5" r=".65" fill="currentColor" />
      </svg>
      {children}
    </a>
  );
}
