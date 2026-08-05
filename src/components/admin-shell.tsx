"use client";

import Link from "next/link";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  async function logout() {
    await createBrowserSupabase().auth.signOut();
    router.replace("/admin/login");
    router.refresh();
  }
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link href="/admin/rooms" className="brand-row">
          <span className="brand-mark">LF</span>
          <span>Lecture Flow</span>
        </Link>
        <div className="top-actions">
          <Link className="button ghost" href="/admin/rooms">
            강의 목록
          </Link>
          <button className="button icon ghost" onClick={logout} aria-label="로그아웃">
            <LogOut size={18} />
          </button>
        </div>
      </header>
      <main className="content">{children}</main>
    </div>
  );
}
