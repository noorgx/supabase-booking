import type { ReactElement } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import Book from "@/pages/Book";
import Catalogue from "@/pages/Catalogue";
import Login from "@/pages/Login";
import MyBookings from "@/pages/MyBookings";
import StaffCalendar from "@/pages/StaffCalendar";

function Private({ children }: { children: ReactElement }) {
  const { session, ready } = useAuth();
  if (!ready) return null;
  return session ? children : <Navigate to={`/login?next=${location.pathname}`} replace />;
}

export default function App() {
  const { session } = useAuth();
  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3 text-sm">
          <Link to="/" className="font-semibold">Book a time</Link>
          <Link to="/me">My bookings</Link>
          <Link to="/staff">Staff calendar</Link>
          <span className="ml-auto">
            {session
              ? <Button variant="ghost" size="sm" onClick={() => supabase.auth.signOut()}>Sign out {session.user.email}</Button>
              : <Link to="/login">Sign in</Link>}
          </span>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Routes>
          <Route path="/" element={<Catalogue />} />
          <Route path="/b/:slug" element={<Book />} />
          <Route path="/login" element={<Login />} />
          <Route path="/me" element={<Private><MyBookings /></Private>} />
          <Route path="/staff" element={<Private><StaffCalendar /></Private>} />
        </Routes>
      </main>
    </div>
  );
}
