import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <section className="section">
      <div className="container empty-state">
        <p className="empty-state__code">404</p>
        <h1 className="section__title">This page could not be found</h1>
        <p className="section__lead">The link may have changed. You can head back home or submit an essay for checking.</p>
        <div className="empty-state__actions">
          <Link to="/" className="button button--ghost">
            Back to home
          </Link>
          <Link to="/check" className="button button--primary">
            Check an essay
          </Link>
        </div>
      </div>
    </section>
  );
}
