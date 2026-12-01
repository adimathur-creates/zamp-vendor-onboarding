import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vendor Onboarding — AI reads, rules decide",
  description: "A working vendor onboarding process: AI reads the documents, 15 written rules make the decision.",
};

const nav = [
  { href: "/", label: "Dashboard" },
  { href: "/new", label: "New submission" },
  { href: "/about", label: "How it works" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
            <Link href="/" className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold">Vendor Onboarding</span>
              <span className="text-xs text-zinc-500">AI reads · rules decide</span>
            </Link>
            <nav className="flex gap-1 text-sm">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} className="rounded-md px-3 py-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900">
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
        <footer className="border-t border-zinc-200 bg-white py-4 text-center text-xs text-zinc-500">
          Built by Aditya Mathur for Zamp&apos;s AI Solutions case study · all vendors and documents are fictional test data
        </footer>
      </body>
    </html>
  );
}
