import { Orbit } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth">
      <div className="panel">
        <div className="mark">
          <Orbit />
        </div>
        {children}
      </div>
    </main>
  );
}
