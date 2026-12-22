"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, X, User, LogOut, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import Logo from "@/components/ui/Logo";
import AnnouncementBanner from "@/components/layout/AnnouncementBanner";

const navLinks = [
  { href: "/",           label: "Home" },
  { href: "/how-it-works", label: "Services" },
  { href: "/locations",  label: "Routes" },
  { href: "/atl-pickup", label: "ATL Pickup" },
  { href: "/about",      label: "About Us" },
  { href: "/contact",    label: "Contact" },
];

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { user, customer, signOut } = useAuth();
  const router = useRouter();

  const handleSignOut = async () => {
    await signOut();
    setOpen(false);
    router.push("/");
  };

  useEffect(() => {
    setMounted(true);
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <>
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled ? "bg-[#0A0A0A]/90 backdrop-blur-xl border-b border-white/6" : "bg-transparent"
      }`}
    >
      <AnnouncementBanner />
      <nav className="max-w-7xl mx-auto px-6 lg:px-10">
        <div className="flex items-center justify-between h-16 lg:h-20">

          {/* Logo */}
          <Link href="/" className="flex items-center group" aria-label="Volt Transportation home">
            <Logo className="h-9 sm:h-10 w-auto" priority />
          </Link>

          {/* Desktop nav — centered */}
          <div className="hidden lg:flex items-center gap-4 xl:gap-8 whitespace-nowrap">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-[#C0C0C0] hover:text-white text-sm font-medium transition-colors relative group"
              >
                {link.label}
                <span className="absolute -bottom-1 left-0 w-0 h-px bg-[#FCC300] group-hover:w-full transition-all duration-200" />
              </Link>
            ))}
          </div>

          {/* Desktop right CTAs */}
          <div className="hidden lg:flex items-center gap-4">
            {mounted && user ? (
              <>
                <Link
                  href="/portal"
                  className="flex items-center gap-1.5 text-[#C0C0C0] hover:text-white text-sm font-medium transition-colors"
                >
                  <User className="w-4 h-4" />
                  {customer?.firstName ?? "My Account"}
                </Link>
                <button
                  onClick={handleSignOut}
                  className="flex items-center gap-1.5 text-[#C0C0C0] hover:text-white text-sm font-medium transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="flex items-center gap-1.5 text-[#C0C0C0] hover:text-white text-sm font-medium transition-colors"
              >
                <User className="w-4 h-4" />
                Log In / Sign Up
              </Link>
            )}
            <Link href="/book">
              <Button
                className="group h-10 bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] text-[15px] font-bold px-6 rounded-md tracking-wide shadow-md shadow-[#FCC300]/25 hover:shadow-[#FCC300]/40 transition-all"
              >
                Book Now
                <ArrowRight className="ml-1.5 w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </Button>
            </Link>
          </div>

          {/* Mobile menu button */}
          <button
            onClick={() => setOpen(!open)}
            className="lg:hidden w-9 h-9 flex items-center justify-center text-white"
          >
            {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {/* Mobile menu */}
      {open && (
        <div className="lg:hidden bg-[#0F0F0F] border-t border-white/8">
          <div className="px-6 py-4 space-y-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="block px-3 py-3 text-[#C0C0C0] hover:text-white text-sm font-medium transition-colors rounded-lg hover:bg-white/5"
              >
                {link.label}
              </Link>
            ))}
            <div className="pt-3 pb-1 border-t border-white/8 mt-2 space-y-2">
              {mounted && user ? (
                <>
                  <Link href="/portal" onClick={() => setOpen(false)}>
                    <button className="w-full text-left px-3 py-3 text-[#C0C0C0] hover:text-white text-sm font-medium flex items-center gap-2">
                      <User className="w-4 h-4" />
                      {customer?.firstName ?? "My Account"}
                    </button>
                  </Link>
                  <button
                    onClick={handleSignOut}
                    className="w-full text-left px-3 py-3 text-[#C0C0C0] hover:text-white text-sm font-medium flex items-center gap-2"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </>
              ) : (
                <Link href="/login" onClick={() => setOpen(false)}>
                  <button className="w-full text-left px-3 py-3 text-[#C0C0C0] hover:text-white text-sm font-medium">
                    Log In / Sign Up
                  </button>
                </Link>
              )}
              <Link href="/book" onClick={() => setOpen(false)}>
                <Button className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-bold">
                  Book Now
                </Button>
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
    {/* Room for the website banner, which sits inside the fixed header. */}
    <div aria-hidden="true" style={{ height: "var(--banner-h, 0px)" }} />
    </>
  );
}
