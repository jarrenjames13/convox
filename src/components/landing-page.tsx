import { ArrowDown, ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Inbox, MessageCircle, Workflow } from "lucide-react";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useSession } from "../lib/session-context";
import { ThemeToggle } from "./theme-toggle";
import "./landing-page.css";

const features = [
  { icon: Inbox, title: "One Inbox for your Pages", description: "See where each inquiry came from and reply with the conversation history in view." },
  { icon: Workflow, title: "Route work to the right Agent", description: "Rotate new inquiries among available Agents assigned to each Page, and hand off unanswered work when its deadline passes." },
  { icon: BarChart3, title: "See where replies are waiting", description: "Review Page activity, response times, and timeout handoffs from the supervisor workspace." },
];

export function LandingPage() {
  const { user, isDemo, needsOnboarding, exitPreview } = useSession();
  const signedIn = Boolean(user && !isDemo);
  const workspaceUrl = needsOnboarding ? "/onboarding" : "/inbox";

  useEffect(() => {
    if (isDemo) exitPreview();
  }, [exitPreview, isDemo]);

  return (
    <div className="landing">
      <header className="landing-header landing-width">
        <Link aria-label="Convox" className="brand" to="/">
          <span className="brand-mark" aria-hidden="true" />
          <span>convo<span className="brand-accent">x</span></span>
        </Link>
        <nav aria-label="Main navigation">
          <a className="landing-nav-features" href="#features">Features</a>
          <Link className="button button--outline" to={signedIn ? workspaceUrl : "/login"}>
            {signedIn ? "Open Inbox" : "Sign in"} <ArrowUpRight aria-hidden="true" size={16} />
          </Link>
          <ThemeToggle />
        </nav>
      </header>

      <main>
        <section className="landing-hero landing-width" aria-labelledby="landing-title">
          <div className="landing-intro">
            <p className="landing-kicker"><MessageCircle aria-hidden="true" size={17} /> Facebook Messenger inbox</p>
            <h1 id="landing-title">One inbox for every Page.</h1>
            <p className="landing-description">
              Convox brings your Facebook Page conversations into one workspace, routes new inquiries to available Agents,
              and gives supervisors a clear view of replies and handoffs.
            </p>
            <div className="landing-actions">
              <Link className="button" to={signedIn ? workspaceUrl : "/preview"}>
                {signedIn ? "Open Inbox" : "Explore the preview"} <ArrowRight aria-hidden="true" size={18} />
              </Link>
              <a className="landing-text-link" href="#features">See how it works <ArrowDown aria-hidden="true" size={15} /></a>
            </div>
          </div>

          <div className="landing-visual">
            <div className="landing-sample" aria-label="Sample Convox inbox">
              <div className="landing-sample-bar">
                <span><Inbox aria-hidden="true" size={16} /> Team inbox</span>
                <span>Sample conversation</span>
              </div>
              <div className="landing-sample-thread">
                <div className="landing-sample-contact">
                  <span className="landing-avatar" aria-hidden="true">MP</span>
                  <div><strong>Morgan Park</strong><small>North Campus Page</small></div>
                  <ArrowDownRight aria-hidden="true" size={17} />
                </div>
                <p className="landing-sample-message">Hi! Is there a campus tour this week?</p>
                <p className="landing-sample-reply">Yes, there’s a tour on Friday. I can send you the details.</p>
                <div className="landing-sample-owner"><span aria-hidden="true" /> Assigned to Taylor</div>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-features" id="features" aria-labelledby="landing-features-title">
          <div className="landing-width">
            <h2 id="landing-features-title">From inquiry to reply</h2>
            <div className="landing-feature-grid">
              {features.map(({ icon: Icon, title, description }) => (
                <article key={title}>
                  <Icon aria-hidden="true" size={22} strokeWidth={1.7} />
                  <h3>{title}</h3>
                  <p>{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
