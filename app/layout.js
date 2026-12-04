import { Inter, Oswald } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const oswald = Oswald({
  variable: "--font-oswald",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
});

export const metadata = {
  title: "Simpleads",
  description:
    "Generate, score, and export qualified leads with Renoweb's intelligent lead generation pipeline.",
  // Publish Search Console verification in the head of every frontend page.
  verification: {
    google: "PqX_zOuAiuxkbAdanm6NYTgQGt0xe-JXQsojayJ2lds",
  },
};

import ClientProviders from "./ClientProviders";
import BetaBanner from "./components/BetaBanner";
import ScrollProgressLine from "./components/ScrollProgressLine";
import { AnalyticsProvider } from "./components/AnalyticsProvider";

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${oswald.variable}`}
      data-scroll-behavior="smooth"
    >
      <head />
      <body>
        <AnalyticsProvider>
          <BetaBanner />
          <ScrollProgressLine />
          {/* # Read APP_ENV on the server; only this nonsecret UI hint crosses into React. */}
          <ClientProviders
            developmentLogin={process.env.APP_ENV === "development"}
          >
            {children}
          </ClientProviders>
        </AnalyticsProvider>
      </body>
    </html>
  );
}
