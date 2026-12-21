import { Suspense, lazy, useEffect, useState } from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import {
  ClientOnly,
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { HelmetProvider } from "react-helmet-async";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { WorkspaceProvider } from "@/contexts/WorkspaceContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { CartProvider } from "@/contexts/CartContext";
import MetaPixelRouteTracker from "@/components/analytics/MetaPixelRouteTracker";
import SiteCustomCodeInjector from "@/components/analytics/SiteCustomCodeInjector";
import CartLauncher from "@/components/store/CartLauncher";
import InactivityManager from "@/components/auth/InactivityManager";
import CookieConsentBanner from "@/components/CookieConsentBanner";
import NotFound from "@/pages/NotFound";
import { reportLovableError } from "@/lib/lovable-error-reporting";
import appCss from "../styles.css?url";

const SITE_TITLE = "NexusFlo24 | CRM, WhatsApp, Email & SMS Marketing Automation";
const SITE_DESCRIPTION =
  "Turn website visitors into paying customers automatically using AI-powered funnels, CRM, email and WhatsApp automation \u2014 no tech skills needed.";
const OG_IMAGE =
  "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/6388b588-2d27-4cdd-8c9e-b878e33ee6e6";

// Tracking tags are queued here and their scripts are fetched only after the page has loaded
// (or on the visitor's first tap, key press or scroll), so they never compete with the app's own code.
const TRACKER_LOADER_SNIPPET = "(function(w,d){var started=false;function add(src){var s=d.createElement('script');s.async=true;s.src=src;d.head.appendChild(s);}function start(){if(started)return;started=true;w.dataLayer=w.dataLayer||[];w.dataLayer.push({'gtm.start':new Date().getTime(),event:'gtm.js'});add('https://www.googletagmanager.com/gtm.js?id=GTM-52MNRXJ4');add('https://www.googletagmanager.com/gtag/js?id=AW-18169219778');add('https://connect.facebook.net/en_US/fbevents.js');}function soon(){w.setTimeout(start,2000);}if(d.readyState==='complete'){soon();}else{w.addEventListener('load',soon);}['pointerdown','keydown','touchstart','scroll'].forEach(function(e){w.addEventListener(e,start,{once:true,passive:true});});})(window,document);";
// GA4 (G-MB7MS71VQE) is fired by GTM container GTM-52MNRXJ4; do not add gtag.js for it here (avoids double-counting).
const GOOGLE_ADS_SNIPPET = "window.dataLayer = window.dataLayer || [];\n      function gtag(){dataLayer.push(arguments);}\n      gtag('js', new Date());\n      gtag('config', 'AW-18169219778');";
const STRUCTURED_DATA = "{\"@context\": \"https://schema.org\", \"@graph\": [{\"@type\": \"Organization\", \"@id\": \"https://nexusflo24.com/#org\", \"name\": \"NexusFlo24\", \"url\": \"https://nexusflo24.com\", \"logo\": \"https://nexusflo24.com/nexusflo24-logo.png\", \"description\": \"AI-powered sales and marketing automation platform with CRM, WhatsApp, Email, SMS, funnels and AI Receptionist.\", \"sameAs\": [\"https://www.facebook.com/nexusflo24\", \"https://www.instagram.com/nexusflo24\", \"https://linkedin.com/company/nexusflo24\"]}, {\"@type\": \"WebSite\", \"url\": \"https://nexusflo24.com\", \"name\": \"NexusFlo24\", \"publisher\": {\"@id\": \"https://nexusflo24.com/#org\"}}, {\"@type\": \"SoftwareApplication\", \"name\": \"NexusFlo24\", \"url\": \"https://nexusflo24.com\", \"applicationCategory\": \"BusinessApplication\", \"applicationSubCategory\": \"Marketing Automation, CRM\", \"operatingSystem\": \"Web, iOS, Android (installable web app)\", \"description\": \"All-in-one AI marketing automation: CRM, Email, WhatsApp and SMS campaigns, automation builder, funnels, forms, booking and an AI telephone receptionist.\", \"featureList\": \"CRM and pipelines, WhatsApp Cloud API campaigns, Email campaigns, SMS campaigns, Visual automation builder, Funnel and form builder, AI Receptionist, AI Client Finder, Booking pages, Analytics\", \"offers\": {\"@type\": \"Offer\", \"url\": \"https://nexusflo24.com/pricing\", \"description\": \"Starter, Plus, Pro and Enterprise plans; 14-day free trial on Starter.\"}, \"publisher\": {\"@id\": \"https://nexusflo24.com/#org\"}}, {\"@type\": \"FAQPage\", \"mainEntity\": [{\"@type\": \"Question\", \"name\": \"What is NexusFlo24?\", \"acceptedAnswer\": {\"@type\": \"Answer\", \"text\": \"NexusFlo24 is an AI-powered marketing automation platform that captures leads, follows up automatically by Email, WhatsApp and SMS, and converts them with funnels, bookings and a built-in CRM.\"}}, {\"@type\": \"Question\", \"name\": \"Does NexusFlo24 support WhatsApp automation?\", \"acceptedAnswer\": {\"@type\": \"Answer\", \"text\": \"Yes. NexusFlo24 uses the official WhatsApp Cloud API with approved templates, and can fall back to SMS or email.\"}}, {\"@type\": \"Question\", \"name\": \"Is there a free trial?\", \"acceptedAnswer\": {\"@type\": \"Answer\", \"text\": \"Yes, the Starter plan includes a 14-day free trial.\"}}, {\"@type\": \"Question\", \"name\": \"Who is NexusFlo24 for?\", \"acceptedAnswer\": {\"@type\": \"Answer\", \"text\": \"Creators, coaches, small businesses and agencies who want an all-in-one alternative to separate CRM, email, WhatsApp and funnel tools.\"}}, {\"@type\": \"Question\", \"name\": \"Does NexusFlo24 have an AI receptionist?\", \"acceptedAnswer\": {\"@type\": \"Answer\", \"text\": \"Yes. The NexusFlo AI Receptionist answers phone calls, books appointments and logs callers into the CRM.\"}}]}]}";
// GDPR: Meta Pixel consent is revoked by default and granted only if marketing cookies were accepted.
const META_PIXEL_SNIPPET = "!function(f,n)\n      {if(f.fbq)return;n=f.fbq=function(){n.callMethod?\n      n.callMethod.apply(n,arguments):n.queue.push(arguments)};\n      if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';\n      n.queue=[];}(window);\n\n      // GDPR: revoke by default; grant only if user previously accepted marketing cookies.\n      try {\n        var stored = localStorage.getItem('nexusflo_cookie_consent');\n        var prefs = stored ? JSON.parse(stored) : null;\n        if (prefs && prefs.marketing === true) {\n          fbq('consent', 'grant');\n        } else {\n          fbq('consent', 'revoke');\n        }\n      } catch (e) {\n        fbq('consent', 'revoke');\n      }\n\n      window.__nf24_inited_pixels = window.__nf24_inited_pixels || [];\n      window.__nf24_inited_pixels.push('4520045111651647');\n      fbq('init', '4520045111651647', {}, {agent: 'lovable'});\n      fbq('track', 'PageView');";

// The chat helper is fetched after the page is usable, so it never delays sign-in or the dashboard.
const ChatbotWidget = lazy(() => import("@/components/ChatbotWidget"));

function DeferredChatbot() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 1500);
    return () => window.clearTimeout(timer);
  }, []);
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <ChatbotWidget />
    </Suspense>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1.0" },
      { name: "google-site-verification", content: "GO9mLPbr-Z2-HDwonevNcHUsigRq79Kyp1lhPtJcu4Q" },
      { title: SITE_TITLE },
      { name: "description", content: SITE_DESCRIPTION },
      { name: "author", content: "NexusFlo24" },
      { property: "og:type", content: "website" },
      { property: "og:image", content: OG_IMAGE },
      { property: "og:title", content: SITE_TITLE },
      { property: "og:description", content: SITE_DESCRIPTION },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: OG_IMAGE },
      { name: "twitter:title", content: SITE_TITLE },
      { name: "twitter:description", content: SITE_DESCRIPTION },
      { name: "theme-color", content: "#0B1F3B" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico?v=3", sizes: "any" },
      { rel: "icon", href: "/favicon-16x16.png?v=3", type: "image/png", sizes: "16x16" },
      { rel: "icon", href: "/favicon-32x32.png?v=3", type: "image/png", sizes: "32x32" },
      { rel: "icon", href: "/favicon-48x48.png?v=3", type: "image/png", sizes: "48x48" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png?v=3", sizes: "180x180" },
      { rel: "manifest", href: "/manifest.webmanifest?v=3" },
    ],
    scripts: [
      { children: GOOGLE_ADS_SNIPPET },
      { type: "application/ld+json", children: STRUCTURED_DATA },
      { children: META_PIXEL_SNIPPET },
      { children: TRACKER_LOADER_SNIPPET },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFound,
  errorComponent: RootErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {/* Google Tag Manager (noscript) */}
        <noscript>
          <iframe
            src="https://www.googletagmanager.com/ns.html?id=GTM-52MNRXJ4"
            height="0"
            width="0"
            style={{ display: "none", visibility: "hidden" }}
          />
        </noscript>
        {/* Meta Pixel <noscript> fallback (must live in <body>, not <head>) */}
        <noscript>
          <img
            height="1"
            width="1"
            style={{ display: "none" }}
            src="https://www.facebook.com/tr?id=4520045111651647&ev=PageView&noscript=1"
            alt=""
          />
        </noscript>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    // ported from main.tsx
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <AuthProvider>
            <CurrencyProvider>
              <CartProvider>
                <WorkspaceProvider>
                  {/* Browser-only helpers and overlays: they read window/localStorage, so they mount after hydration. */}
                  <ClientOnly fallback={null}>
                    <MetaPixelRouteTracker />
                    <SiteCustomCodeInjector />
                  </ClientOnly>
                  <Outlet />
                  <ClientOnly fallback={null}>
                    <CartLauncher />
                    <InactivityManager />
                    <DeferredChatbot />
                    <CookieConsentBanner />
                  </ClientOnly>
                </WorkspaceProvider>
              </CartProvider>
            </CurrencyProvider>
          </AuthProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </HelmetProvider>
  );
}

function RootErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();

  useEffect(() => {
    console.error(error);
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}
