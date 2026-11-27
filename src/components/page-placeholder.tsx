import { ArrowRight, CircleCheck, CircleHelp, Construction } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from './ui/card';

export type PlaceholderFeature = {
  title: string;
  description: string;
};

type PagePlaceholderProps = {
  eyebrow: string;
  title: string;
  description: string;
  features: PlaceholderFeature[];
};

export function PagePlaceholder({ eyebrow, title, description, features }: PagePlaceholderProps) {
  return (
    <div className="route-screen">
      <header className="page-heading">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-description">{description}</p>
      </header>

      <Card className="build-notice">
        <div className="build-notice-icon" aria-hidden="true">
          <Construction size={21} />
        </div>
        <div className="build-notice-copy">
          <p className="build-notice-title">Shell ready · feature contract pending</p>
          <p>
            This screen is a placeholder for the next implementation slice. It contains no live
            customer data and makes no backend requests.
          </p>
        </div>
        <span className="preview-badge">UI preview</span>
      </Card>

      <div className="placeholder-grid">
        <Card className="placeholder-card">
          <div className="placeholder-card-heading">
            <CircleCheck aria-hidden="true" size={18} />
            <h2>Planned for this screen</h2>
          </div>
          <ul className="feature-list">
            {features.map((feature) => (
              <li key={feature.title}>
                <span className="feature-check" aria-hidden="true">✓</span>
                <span>
                  <strong>{feature.title}</strong>
                  <small>{feature.description}</small>
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="placeholder-card next-step-card">
          <div className="placeholder-card-heading">
            <CircleHelp aria-hidden="true" size={18} />
            <h2>Connected in a later slice</h2>
          </div>
          <p>
            The API contract and user workflow for this screen will be added in order. The current
            preview keeps navigation and theme behavior reviewable now.
          </p>
          <Link className="text-link" to="/inbox">
            Open My Inbox <ArrowRight aria-hidden="true" size={15} />
          </Link>
        </Card>
      </div>
    </div>
  );
}
