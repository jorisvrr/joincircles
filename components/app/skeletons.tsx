import type { CSSProperties } from "react";

/*
 * Shapes of what is coming, drawn at the size it will arrive, so nothing moves when it does.
 * Each page's loading.tsx uses the one that matches it.
 */
const B = ({ w, h, r, style }: { w?: number | string; h: number; r?: number; style?: CSSProperties }) => (
  <span className="skeleton" style={{ display: "block", width: w ?? "100%", height: h, borderRadius: r ?? 8, ...style }} />
);

function Frame({ children, label = "Loading" }: { children: React.ReactNode; label?: string }) {
  return (
    <div className="page" role="status" aria-busy="true" aria-label={label}>
      {children}
    </div>
  );
}

export function Title({ actions = 2, width = 140 }: { actions?: number; width?: number }) {
  return (
    <div className="head" aria-hidden="true">
      <B w={width} h={28} />
      <span style={{ display: "flex", gap: 8 }}>{Array.from({ length: actions }, (_, i) => <B key={i} w={38} h={38} r={19} />)}</span>
    </div>
  );
}

export function Posts({ count = 4 }: { count?: number }) {
  return (
    <div className="feed" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="post">
          <B w={40} h={40} r={20} />
          <div className="main" style={{ display: "grid", gap: 7, paddingBottom: 10 }}>
            <B w={150 + ((i * 37) % 60)} h={14} />
            <B w={110} h={12} />
            <B h={14} style={{ marginTop: 4 }} />
            <B w={i % 2 ? "62%" : "84%"} h={14} />
            {i % 3 === 1 && <B h={180} r={14} style={{ marginTop: 6 }} />}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Rows({ count = 6, avatar = 40 }: { count?: number; avatar?: number }) {
  return (
    <div className="list" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="row">
          <B w={avatar} h={avatar} r={avatar / 2} style={{ flexShrink: 0 }} />
          <span className="grow" style={{ display: "grid", gap: 6 }}>
            <B w={120 + ((i * 29) % 70)} h={14} />
            <B w={`${55 + ((i * 13) % 30)}%`} h={12} />
          </span>
        </div>
      ))}
    </div>
  );
}

export const TodaySkeleton = () => (
  <Frame>
    <div className="today-head" aria-hidden="true">
      <span style={{ display: "grid", gap: 6 }}><B w={220} h={26} /><B w={150} h={13} /></span>
      <span style={{ display: "flex", gap: 8 }}><B w={38} h={38} r={19} /><B w={36} h={36} r={18} /></span>
    </div>
    <div style={{ display: "flex", gap: 8 }} aria-hidden="true"><B w={150} h={36} r={18} /><B w={170} h={36} r={18} /></div>
    <div className="section" aria-hidden="true"><B w={120} h={19} style={{ marginBottom: 10 }} /><Rows count={2} /></div>
    <div className="section" aria-hidden="true"><B w={160} h={19} style={{ marginBottom: 10 }} /><Posts count={2} /></div>
  </Frame>
);

export const NetworkSkeleton = () => (
  <Frame>
    <Title />
    <B h={34} r={10} style={{ marginBottom: 16 }} />
    <div style={{ display: "flex", gap: 8, marginBottom: 12 }} aria-hidden="true">{[86, 112, 90, 70].map((w) => <B key={w} w={w} h={32} r={16} />)}</div>
    <B h={64} r={16} style={{ marginBottom: 12 }} />
    <Posts />
  </Frame>
);

export const ListSkeleton = ({ title = 140, actions = 1, search = false }: { title?: number; actions?: number; search?: boolean }) => (
  <Frame>
    <Title width={title} actions={actions} />
    {search && <B h={44} r={12} style={{ marginBottom: 16 }} />}
    <Rows count={7} />
  </Frame>
);

export const ThreadSkeleton = () => (
  <Frame>
    <div className="bar" aria-hidden="true"><B w={90} h={20} /><span style={{ display: "flex", gap: 8, alignItems: "center" }}><B w={30} h={30} r={15} /><B w={110} h={16} /></span><B w={44} h={44} r={22} /></div>
    <div className="thread" aria-hidden="true">
      {[62, 44, 70, 38, 55, 48].map((w, i) => (
        <B key={i} w={w + "%"} h={i % 3 ? 38 : 58} r={20} style={{ alignSelf: i % 2 ? "flex-end" : "flex-start", marginTop: 6 }} />
      ))}
    </div>
  </Frame>
);

export const ProfileSkeleton = () => (
  <Frame>
    <div className="profile" aria-hidden="true">
      <div className="cover" />
      <div className="top"><B w={88} h={88} r={44} style={{ boxShadow: "0 0 0 4px #000" }} /></div>
      <span style={{ display: "grid", gap: 8, marginTop: 12 }}>
        <B w={190} h={24} />
        <B w={110} h={14} />
        <B w={240} h={15} />
        <B w={200} h={13} />
      </span>
      <span className="profile-actions"><B h={40} r={20} /><B h={40} r={20} /></span>
    </div>
    <div className="section"><Posts count={2} /></div>
  </Frame>
);

export const AccountSkeleton = () => (
  <Frame>
    <Title actions={0} width={120} />
    <B h={200} r={16} style={{ maxWidth: 440, margin: "0 auto 20px" }} />
    <Rows count={4} avatar={28} />
  </Frame>
);
