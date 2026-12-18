import { Link, useParams, Navigate, useLocation } from "@/lib/router-compat";
import Layout from "@/components/layout/Layout";
import Seo from "@/components/seo/Seo";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  Play,
  Star,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useAcademyCourses, useLocalCoursePrice } from "@/hooks/useAcademy";
import CurrencySwitcher from "@/components/layout/CurrencySwitcher";
import EnrolDialog from "@/components/academy/EnrolDialog";
import { fbqTrack, fbqTrackOnce } from "@/lib/analytics/metaPixel";
import { findCourseBySlug } from "@/lib/academy/courseSlug";

const AcademyCourse = () => {
  const { slug } = useParams<{ slug: string }>();
  const { data: courses = [], isFetching } = useAcademyCourses();
  const location = useLocation();
  const course = findCourseBySlug(courses, slug);
  const { user } = useAuth();
  const { workspaces } = useWorkspace();
  const wsId = workspaces?.[0]?.id;
  const [enrolOpen, setEnrolOpen] = useState(false);
  const [hasAccess, setHasAccess] = useState(false);
  const [bookingUrl, setBookingUrl] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("enrolment");
    if (params.get("enrolment_cancelled")) toast.info("Payment cancelled — you can try again any time.");
    if (!id) return;
    supabase.functions.invoke("academy-enrol", { body: { action: "verify", enrolmentId: id } }).then(({ data }) => {
      const st = (data as any)?.status;
      const p = (data as any)?.purchase;
      if (p?.event_id) {
        // Server-verified payment only; once per enrolment even on refresh.
        fbqTrackOnce(p.event_id, "Purchase", {
          content_ids: [p.course_slug ?? slug], content_name: (data as any)?.course_title,
          content_type: "product", value: p.value, currency: p.currency, num_items: 1,
        }, p.event_id);
      }
      if (st && st !== "pending_payment") {
        setHasAccess(true);
        const url = (data as any)?.booking_url as string | null;
        if (url) setBookingUrl(url.replace(/^https:\/\/nexusflo24\.com/, window.location.origin));
        toast.success("Payment received! Check your email, or pick your class time below.");
      } else toast.info("We're still confirming your payment. Refresh in a moment.");
    });
  }, []);

  const local = useLocalCoursePrice(course ?? { premium: false, priceMinor: 0, currency: "GBP" });
  // ViewContent once per course page view (after the route PageView).
  useEffect(() => {
    if (!course) return;
    const t = setTimeout(() => fbqTrack("ViewContent", {
      content_ids: [course.slug], content_name: course.title, content_type: "product",
      ...(local.minor > 0 ? { value: local.minor / 100, currency: local.currency } : {}),
    }), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course?.slug]);

  if (!course) return isFetching ? null : <Navigate to="/academy" replace />;
  // Badly copied link (stray/invisible characters) → swap in the clean address.
  if (slug !== course.slug) {
    return <Navigate to={`/academy/${course.slug}${location.search}${location.hash}`} replace />;
  }
  const price = local.label;
  const enrolLabel = course.priceMinor > 0 ? `Book Live Class · ${price}` : course.premium ? "Enrolment opening soon" : "Book Free Live Class";

  const related = courses.filter((c) => c.slug !== course.slug).slice(0, 3);

  return (
    <Layout>
      <Seo
        title={`${course.title} – NexusFlo24 Academy`}
        description={course.tagline}
      />

      {/* Hero */}
      <section className="relative overflow-hidden bg-hero py-20">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -top-32 left-1/4 h-[420px] w-[420px] rounded-full bg-accent/20 blur-3xl" />
          <div className="absolute bottom-0 right-0 h-[320px] w-[320px] rounded-full bg-accent/10 blur-3xl" />
        </div>
        <div className="container relative grid gap-10 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <Link
              to="/academy"
              className="inline-flex items-center gap-2 text-sm text-primary-foreground/70 hover:text-accent"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Academy
            </Link>
            <span className="mt-5 inline-flex items-center gap-2 rounded-full border border-gold/30 bg-navy-light/50 px-4 py-1.5 text-sm text-gold backdrop-blur">
              <GraduationCap className="h-3.5 w-3.5" /> {course.category}
            </span>
            <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-primary-foreground md:text-5xl">
              {course.title}
            </h1>
            <p className="mt-4 max-w-xl text-lg text-primary-foreground/75">
              {course.tagline}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-primary-foreground/70">
              <span className="flex items-center gap-2">
                <Star className="h-4 w-4 fill-accent text-accent" /> {price}
                {course.priceMinor > 0 && <CurrencySwitcher variant="compact" className="border border-accent/30 text-primary-foreground hover:text-primary" />}
              </span>
              <span className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-accent" /> {course.lessons} lessons
              </span>
              <span className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-accent" /> {course.duration}
              </span>
            </div>
            {hasAccess && (
              <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-gold/30 bg-navy-light/50 px-4 py-3 text-sm text-gold">
                <CheckCircle2 className="h-4 w-4" /> Payment confirmed — we've emailed you. Choose your live class time now:
                {bookingUrl && (
                  <a href={bookingUrl}>
                    <Button size="sm" className="bg-gradient-gold text-primary">Select date &amp; time</Button>
                  </a>
                )}
              </div>
            )}
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" disabled={course.premium && course.priceMinor <= 0} onClick={() => setEnrolOpen(true)} className="group h-12 bg-gradient-gold px-7 text-primary shadow-gold hover:opacity-95">
                <span className="font-semibold">{enrolLabel}</span>
                <ArrowRight className="ml-1 h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Button>
              <a href="#syllabus">
                <Button size="lg" variant="outline" className="h-12 border-accent/40 bg-transparent px-7 text-primary-foreground hover:bg-accent/10 hover:text-primary-foreground">
                  View Syllabus
                </Button>
              </a>
            </div>
          </div>

          <div className="relative">
            <div className="rounded-2xl bg-gradient-to-br from-accent/50 via-border to-accent/20 p-[1px] shadow-card">
              <div className="overflow-hidden rounded-2xl bg-card">
                <div className="relative h-64">
                  <img
                    src={course.image}
                    alt={course.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-primary/70 via-primary/20 to-transparent" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-gold shadow-gold">
                      <Play className="h-6 w-6 translate-x-0.5 fill-primary text-primary" />
                    </div>
                  </div>
                  <span
                    className={`absolute left-3 top-3 inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur ${
                      course.premium ? "bg-gradient-gold text-primary shadow-gold" : "bg-card/90 text-primary"
                    }`}
                  >
                    {course.premium ? "Premium" : "Free"}
                  </span>
                </div>
                <div className="space-y-3 p-5">
                  <p className="text-sm text-muted-foreground">Instructor</p>
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-gold text-sm font-bold text-primary shadow-gold">
                      {course.instructor.name.charAt(0)}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-primary">{course.instructor.name}</p>
                      <p className="text-xs text-muted-foreground">{course.instructor.title}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Overview */}
      <section className="bg-background py-16">
        <div className="container grid max-w-6xl gap-10 lg:grid-cols-[2fr_1fr]">
          <div>
            <h2 className="text-3xl font-bold text-primary">About this course</h2>
            <p className="mt-4 text-muted-foreground leading-relaxed">{course.description}</p>

            <h3 className="mt-10 text-xl font-bold text-primary">What you'll learn</h3>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {course.outcomes.map((o) => (
                <li key={o} className="flex items-start gap-3 rounded-xl border bg-card p-4 shadow-card">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
                  <span className="text-sm text-primary">{o}</span>
                </li>
              ))}
            </ul>
          </div>
          <aside className="rounded-2xl border bg-card p-6 shadow-card h-fit">
            <h3 className="text-base font-bold text-primary">Who this is for</h3>
            <ul className="mt-4 space-y-2">
              {course.audience.map((a) => (
                <li key={a} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                  {a}
                </li>
              ))}
            </ul>
            <div className="mt-6 border-t pt-6">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Includes</p>
              <ul className="mt-3 space-y-2 text-sm text-primary">
                <li className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-accent" /> {course.lessons} on-demand lessons</li>
                <li className="flex items-center gap-2"><Clock className="h-4 w-4 text-accent" /> {course.duration} of content</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-accent" /> Live class with an instructor</li>
                <li className="flex items-center gap-2"><Users className="h-4 w-4 text-accent" /> Community access</li>
              </ul>
            </div>
          </aside>
        </div>
      </section>

      {/* Syllabus */}
      <section id="syllabus" className="bg-surface py-20">
        <div className="container max-w-4xl">
          <h2 className="text-center text-3xl font-bold text-primary">Course syllabus</h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
            {course.modules.length} modules · {course.lessons} lessons · {course.duration}
          </p>
          <div className="mt-10 space-y-5">
            {course.modules.map((m, mi) => (
              <div key={m.title} className="rounded-2xl border bg-card p-6 shadow-card">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                      Module {mi + 1}
                    </p>
                    <h3 className="mt-1 text-lg font-bold text-primary">{m.title}</h3>
                  </div>
                  <span className="rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-semibold text-accent">
                    {m.lessons.length} lessons
                  </span>
                </div>
                <ul className="mt-5 divide-y border-t">
                  {m.lessons.map((l, li) => (
                    <li key={l.title} className="flex items-center justify-between gap-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/10">
                          <Play className="h-3.5 w-3.5 translate-x-px fill-accent text-accent" />
                        </div>
                        <span className="truncate text-sm text-primary">
                          {li + 1}. {l.title}
                        </span>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">{l.duration}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Related */}
      <section className="bg-background py-16">
        <div className="container max-w-6xl">
          <h2 className="mb-8 text-2xl font-bold text-primary">More courses</h2>
          <div className="grid gap-6 md:grid-cols-3">
            {related.map((c) => (
              <Link
                key={c.slug}
                to={`/academy/${c.slug}`}
                className="group rounded-2xl border bg-card p-4 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-accent/50 hover:shadow-card-hover"
              >
                <div className="overflow-hidden rounded-xl">
                  <img
                    src={c.image}
                    alt={c.title}
                    loading="lazy"
                    className="h-32 w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-accent">{c.category}</p>
                <p className="mt-1 text-sm font-bold text-primary">{c.title}</p>
                <p className="mt-2 text-xs text-muted-foreground">{c.lessons} lessons · {c.duration}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="relative overflow-hidden bg-hero py-16 text-center">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/15 blur-3xl" />
        </div>
        <div className="container relative max-w-2xl">
          <h2 className="text-3xl font-bold text-primary-foreground">Ready to start {course.title}?</h2>
          <p className="mx-auto mt-4 max-w-md text-primary-foreground/70">
            Lesson videos are on the way. Meanwhile, book a live class and we'll agree a date with you after enrolment.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" disabled={course.premium && course.priceMinor <= 0} onClick={() => setEnrolOpen(true)} className="group h-12 bg-gradient-gold px-7 text-primary shadow-gold hover:opacity-95">
              <span className="font-semibold">{enrolLabel}</span>
              <ArrowRight className="ml-1 h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Button>
            <Link to="/academy">
              <Button size="lg" variant="outline" className="h-12 border-accent/40 bg-transparent px-7 text-primary-foreground hover:bg-accent/10 hover:text-primary-foreground">
                Browse All Courses
              </Button>
            </Link>
          </div>
          <p className="mt-5 text-xs text-primary-foreground/50">Secure payments via Stripe · Class date agreed with you after enrolment</p>
        </div>
      </section>
      <EnrolDialog course={course} open={enrolOpen} onOpenChange={setEnrolOpen} />
    </Layout>
  );
};

export default AcademyCourse;
