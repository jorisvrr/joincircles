"use client";
/* Last resort when the root layout itself fails. It renders its own document, so styles are inline. */
export default function GlobalError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#09090b",
          color: "#fff",
          font: "17px/1.5 system-ui, -apple-system, sans-serif",
          textAlign: "center",
          padding: 24,
        }}
      >
        <title>Circles</title>
        <main>
          <h1
            style={{
              font: "400 2.25rem/1.15 ui-serif, Georgia, serif",
              margin: "0 0 12px",
            }}
          >
            Something went wrong.
          </h1>
          <p style={{ color: "rgb(255 255 255 / 0.62)", margin: "0 0 28px" }}>
            Please try again in a moment.
          </p>
          <button
            onClick={() => retry()}
            style={{
              font: "600 17px system-ui, sans-serif",
              minHeight: 50,
              padding: "0 28px",
              borderRadius: 999,
              border: 0,
              background: "#fff",
              color: "#09090b",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
