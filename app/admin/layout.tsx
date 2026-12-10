import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    default: "Newsroom",
    template: "%s | Dweep Tulika Newsroom",
  },
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
  alternates: {
    canonical: null,
  },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
